// Sloppy API - Vercel Serverless (Node.js + Postgres)
// Port dari api.php. Frontend tetap memanggil /api.php?action=... (lihat vercel.json)
const { Pool, types } = require('pg');

// Samakan tipe data dengan output PHP/MySQL: angka sebagai number, tanggal sebagai string
types.setTypeParser(20, (v) => parseInt(v, 10));     // bigint (COUNT, SUM int)
types.setTypeParser(1700, (v) => parseFloat(v));      // numeric
types.setTypeParser(1082, (v) => v);                  // date
types.setTypeParser(1114, (v) => v);                  // timestamp

const pool =
  global._sloppyPool ||
  (global._sloppyPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 1,
  }));

class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// ---------- helper DB ----------
const q = (c, sql, p = []) => {
  let i = 0;
  return c.query(sql.replace(/\?/g, () => '$' + ++i), p);
};
const rows = async (c, sql, p = []) => (await q(c, sql, p)).rows;
const scalar = async (c, sql, p = []) => {
  const r = (await q(c, sql, p)).rows[0];
  return r ? Object.values(r)[0] : false;
};
const tableExists = async (c, t) =>
  Number(await scalar(c, 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ?', [t])) > 0;

// ---------- helper input ----------
const trimStr = (v) => String(v ?? '').trim();
const reqText = (inp, key, label) => {
  const v = trimStr(inp[key]);
  if (v === '') throw new ApiError(`${label} wajib diisi`);
  return v;
};
const num = (inp, key, def = 0) => {
  const v = inp[key];
  return v === '' || v === null || v === undefined ? def : Number(v);
};
const int = (v) => parseInt(v, 10) || 0;

function normalizeItems(items) {
  const merged = {};
  for (const it of Array.isArray(items) ? items : []) {
    const mid = int(it?.menu_id);
    const qty = int(it?.quantity);
    if (mid > 0 && qty > 0) merged[mid] = (merged[mid] || 0) + qty;
  }
  if (!Object.keys(merged).length) throw new ApiError('Pilih minimal 1 menu');
  return merged;
}

async function insertSub(c, table, idCol, id, items) {
  for (const [menuId, qty] of Object.entries(items)) {
    const harga = await scalar(c, 'SELECT harga FROM menu WHERE menu_id = ?', [menuId]);
    if (harga === false) throw new ApiError(`Menu #${menuId} tidak ditemukan`);
    await q(c, `INSERT INTO ${table} (${idCol}, menu_id, quantity, subtotal) VALUES (?, ?, ?, ?)`, [id, menuId, qty, Number(harga) * qty]);
  }
}

const recalcInvoice = (c, id) =>
  q(
    c,
    `UPDATE invoice SET
       quantity    = (SELECT COALESCE(SUM(quantity), 0) FROM sub_invoice WHERE invoice_id = ?),
       harga_total = (SELECT COALESCE(SUM(subtotal), 0) FROM sub_invoice WHERE invoice_id = ?)
     WHERE invoice_id = ?`,
    [id, id, id]
  );

const recalcPo = (c, id) =>
  q(c, 'UPDATE sistem_po SET quantity = (SELECT COALESCE(SUM(quantity), 0) FROM sub_po WHERE po_id = ?) WHERE po_id = ?', [id, id]);

// sign = -1 kurangi stok (penjualan), +1 kembalikan stok
async function applyStock(c, items, sign) {
  const hasSemi = (await tableExists(c, 'menu_bahan_setengah_jadi')) && (await tableExists(c, 'bahan_setengah_jadi'));
  for (const [menuId, qty] of Object.entries(items)) {
    if (hasSemi) {
      for (const l of await rows(c, 'SELECT semi_id, qty_per_porsi FROM menu_bahan_setengah_jadi WHERE menu_id = ?', [menuId])) {
        await q(c, 'UPDATE bahan_setengah_jadi SET quantity = GREATEST(0, quantity + ?) WHERE bsj_id = ?', [sign * qty * Number(l.qty_per_porsi), l.semi_id]);
      }
    }
    for (const l of await rows(c, 'SELECT bahan_id, quantity FROM menu_bahan WHERE menu_id = ?', [menuId])) {
      await q(c, 'UPDATE bahan SET quantity = GREATEST(0, quantity + ?) WHERE bahan_id = ?', [sign * qty * Number(l.quantity), l.bahan_id]);
    }
  }
}

async function invoiceItems(c, id) {
  const out = {};
  for (const r of await rows(c, 'SELECT menu_id, quantity FROM sub_invoice WHERE invoice_id = ?', [id])) out[r.menu_id] = Number(r.quantity);
  return out;
}

async function requireRow(c, sql, params, msg) {
  if ((await scalar(c, sql, params)) === false) throw new ApiError(msg, 404);
}

// ---------- tanggal (zona Asia/Jakarta) ----------
const jakartaToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
const validDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
};
const addDays = (s, n) => {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const addMonths = (s, n) => {
  const [y, m] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
};

// ---------- rekap dashboard (from termasuk, to tidak termasuk) ----------
async function dashPeriod(c, from, to) {
  const p = [from, to];
  const first = async (sql) => (await rows(c, sql, p))[0];

  const invoice = await first(`
    SELECT COUNT(*) AS jumlah, COALESCE(SUM(harga_total), 0) AS omzet, COALESCE(SUM(quantity), 0) AS item
    FROM invoice WHERE tanggal_invoice >= ? AND tanggal_invoice < ?`);

  const belum = await first(`
    SELECT COUNT(*) AS jumlah, COALESCE(SUM(i.harga_total), 0) AS total
    FROM invoice i
    WHERE i.tanggal_invoice >= ? AND i.tanggal_invoice < ?
      AND NOT EXISTS (SELECT 1 FROM payment pay WHERE pay.invoice_id = i.invoice_id)`);

  const pembayaran = await rows(c, `
    SELECT metode, COUNT(*) AS jumlah, COALESCE(SUM(total), 0) AS total
    FROM payment WHERE tanggal >= ? AND tanggal < ?
    GROUP BY metode ORDER BY 3 DESC`, p);

  const menu = await rows(c, `
    SELECT m.nama_menu, SUM(si.quantity) AS qty, SUM(si.subtotal) AS omzet
    FROM sub_invoice si
    JOIN invoice i ON i.invoice_id = si.invoice_id
    JOIN menu m    ON m.menu_id    = si.menu_id
    WHERE i.tanggal_invoice >= ? AND i.tanggal_invoice < ?
    GROUP BY m.menu_id, m.nama_menu
    ORDER BY 2 DESC, 3 DESC LIMIT 5`, p);

  const poMasuk = await first(`SELECT COUNT(*) AS jumlah, COALESCE(SUM(quantity), 0) AS item FROM sistem_po WHERE tanggal_order >= ? AND tanggal_order < ?`);
  const poAmbil = await first(`SELECT COUNT(*) AS jumlah, COALESCE(SUM(quantity), 0) AS item FROM sistem_po WHERE tanggal_pengambilan >= ? AND tanggal_pengambilan < ?`);
  const supply = await first(`SELECT COUNT(*) AS jumlah FROM supply WHERE tanggal >= ? AND tanggal < ?`);
  const produksi = (await tableExists(c, 'produksi_semi_bahan'))
    ? await first(`SELECT COUNT(*) AS jumlah, COALESCE(SUM(qty_dibuat), 0) AS dibuat FROM produksi_semi_bahan WHERE tanggal >= ? AND tanggal < ?`)
    : { jumlah: 0, dibuat: 0 };

  return {
    invoice,
    belum_bayar: belum,
    uang_masuk: pembayaran.reduce((s, r) => s + Number(r.total), 0),
    pembayaran,
    menu,
    po_masuk: poMasuk,
    po_ambil: poAmbil,
    supply,
    produksi,
  };
}

// ---------- GET ----------
async function handleGet(c, action, query) {
  switch (action) {
    case 'bootstrap': {
      const semi = (await tableExists(c, 'bahan_setengah_jadi'))
        ? await rows(c, 'SELECT bsj_id AS id, nama_bsj AS nama_bahan, satuan, quantity, safety_stock FROM bahan_setengah_jadi ORDER BY nama_bsj')
        : [];
      return {
        ok: true,
        customers: await rows(c, 'SELECT * FROM customer ORDER BY nama_customer'),
        suppliers: await rows(c, 'SELECT * FROM supplier ORDER BY nama_supplier'),
        bahan: await rows(c, 'SELECT * FROM bahan ORDER BY nama_bahan'),
        semi,
        menu: await rows(c, 'SELECT * FROM menu ORDER BY nama_menu'),
        invoices: await rows(c, `
          SELECT i.*, (SELECT COUNT(*) FROM payment p WHERE p.invoice_id = i.invoice_id) AS sudah_bayar
          FROM invoice i ORDER BY i.invoice_id DESC`),
        payments: await rows(c, 'SELECT * FROM payment ORDER BY payment_id DESC'),
        opname: await rows(c, `
          SELECT o.*, b.nama_bahan FROM opname o
          JOIN bahan b ON b.bahan_id = o.bahan_id ORDER BY o.opname_id DESC`),
        pos: await rows(c, `
          SELECT p.*, cu.nama_customer FROM sistem_po p
          JOIN customer cu ON cu.no_telepon = p.no_telepon ORDER BY p.po_id DESC`),
      };
    }

    case 'invoice_detail':
      return {
        ok: true,
        items: await rows(c, `
          SELECT si.*, m.nama_menu, m.harga FROM sub_invoice si
          JOIN menu m ON m.menu_id = si.menu_id
          WHERE si.invoice_id = ? ORDER BY m.nama_menu`, [int(query.invoice_id)]),
      };

    case 'po_detail':
      return {
        ok: true,
        items: await rows(c, `
          SELECT sp.*, m.nama_menu, m.harga FROM sub_po sp
          JOIN menu m ON m.menu_id = sp.menu_id
          WHERE sp.po_id = ? ORDER BY m.nama_menu`, [int(query.po_id)]),
      };

    case 'dashboard': {
      let date = String(query.date || '');
      if (!validDate(date)) date = jakartaToday();
      let month = String(query.month || '');
      if (!validDate(month + '-01')) month = jakartaToday().slice(0, 7);

      const mFrom = month + '-01';
      const mTo = addMonths(mFrom, 1);
      const dNext = addDays(date, 1);

      return {
        ok: true,
        date,
        month,
        harian: {
          ...(await dashPeriod(c, date, dNext)),
          daftar_invoice: await rows(c, `
            SELECT i.invoice_id, i.tanggal_invoice, i.quantity, i.harga_total,
                   (SELECT COUNT(*) FROM payment p WHERE p.invoice_id = i.invoice_id) AS sudah_bayar
            FROM invoice i
            WHERE i.tanggal_invoice >= ? AND i.tanggal_invoice < ?
            ORDER BY i.invoice_id DESC LIMIT 100`, [date, dNext]),
        },
        kemarin: await dashPeriod(c, addDays(date, -1), date),
        bulanan: {
          ...(await dashPeriod(c, mFrom, mTo)),
          per_hari: await rows(c, `
            SELECT tanggal_invoice::date AS tgl, COUNT(*) AS jumlah, COALESCE(SUM(harga_total), 0) AS omzet
            FROM invoice
            WHERE tanggal_invoice >= ? AND tanggal_invoice < ?
            GROUP BY tanggal_invoice::date ORDER BY tgl`, [mFrom, mTo]),
        },
        bulan_lalu: await dashPeriod(c, addMonths(mFrom, -1), mFrom),
      };
    }

    default:
      throw new ApiError('Action GET tidak dikenal');
  }
}

// ---------- POST (dijalankan di dalam transaksi) ----------
async function handlePost(c, action, input) {
  const insId = async (sql, params, col) => (await q(c, sql + ` RETURNING ${col}`, params)).rows[0][col];

  switch (action) {
    // customer
    case 'add_customer':
      await q(c, 'INSERT INTO customer (no_telepon, nama_customer, alamat) VALUES (?, ?, ?)', [
        reqText(input, 'no_telepon', 'No. telepon'), reqText(input, 'nama_customer', 'Nama customer'), trimStr(input.alamat) || null]);
      return 'Customer tersimpan';
    case 'update_customer':
      await q(c, 'UPDATE customer SET nama_customer = ?, alamat = ? WHERE no_telepon = ?', [
        reqText(input, 'nama_customer', 'Nama customer'), trimStr(input.alamat) || null, reqText(input, 'no_telepon', 'No. telepon')]);
      return 'Customer diperbarui';
    case 'delete_customer':
      await q(c, 'DELETE FROM customer WHERE no_telepon = ?', [reqText(input, 'no_telepon', 'No. telepon')]);
      return 'Customer dihapus';

    // supplier
    case 'add_supplier':
      await q(c, 'INSERT INTO supplier (nama_supplier, alamat, no_telepon) VALUES (?, ?, ?)', [
        reqText(input, 'nama_supplier', 'Nama supplier'), trimStr(input.alamat) || null, reqText(input, 'no_telepon', 'No. telepon')]);
      return 'Supplier tersimpan';
    case 'update_supplier':
      await q(c, 'UPDATE supplier SET nama_supplier = ?, alamat = ?, no_telepon = ? WHERE supplier_id = ?', [
        reqText(input, 'nama_supplier', 'Nama supplier'), trimStr(input.alamat) || null, reqText(input, 'no_telepon', 'No. telepon'), int(input.supplier_id)]);
      return 'Supplier diperbarui';
    case 'delete_supplier':
      await q(c, 'DELETE FROM supplier WHERE supplier_id = ?', [int(input.supplier_id)]);
      return 'Supplier dihapus';

    // bahan baku
    case 'add_bahan':
      await q(c, 'INSERT INTO bahan (nama_bahan, satuan, quantity, safety_stock) VALUES (?, ?, ?, ?)', [
        reqText(input, 'nama_bahan', 'Nama bahan'), reqText(input, 'satuan', 'Satuan'),
        Math.max(0, num(input, 'quantity')), Math.max(0, num(input, 'safety_stock', 2))]);
      return 'Bahan baku tersimpan';
    case 'update_bahan':
      await q(c, 'UPDATE bahan SET nama_bahan = ?, satuan = ?, quantity = ?, safety_stock = ? WHERE bahan_id = ?', [
        reqText(input, 'nama_bahan', 'Nama bahan'), reqText(input, 'satuan', 'Satuan'),
        Math.max(0, num(input, 'quantity')), Math.max(0, num(input, 'safety_stock', 2)), int(input.bahan_id)]);
      return 'Bahan baku diperbarui';
    case 'delete_bahan':
      await q(c, 'DELETE FROM bahan WHERE bahan_id = ?', [int(input.bahan_id)]);
      return 'Bahan baku dihapus';

    // bahan setengah jadi
    case 'produce_semi': {
      if (!(await tableExists(c, 'bahan_setengah_jadi'))) throw new ApiError('Tabel bahan_setengah_jadi belum ada di database.');
      const nama = reqText(input, 'nama_bahan', 'Nama bahan setengah jadi');
      const satuan = reqText(input, 'satuan', 'Satuan');
      const safety = Math.max(0, num(input, 'safety_stock', 2));
      const qtyBuat = num(input, 'qty_dibuat');
      if (qtyBuat <= 0) throw new ApiError('Jumlah dibuat harus lebih dari 0');

      const bahanId = int(input.bahan_id);
      const qtyPakai = num(input, 'qty_bahan_pakai');
      const potong = bahanId > 0 && qtyPakai > 0;

      let semiId = int(input.semi_id);
      if (!semiId) {
        semiId = Number(await scalar(c, 'SELECT bsj_id FROM bahan_setengah_jadi WHERE LOWER(nama_bsj) = LOWER(?) LIMIT 1', [nama])) || 0;
      }
      if (semiId) {
        await q(c, 'UPDATE bahan_setengah_jadi SET nama_bsj = ?, satuan = ?, safety_stock = ? WHERE bsj_id = ?', [nama, satuan, safety, semiId]);
      } else {
        semiId = await insId('INSERT INTO bahan_setengah_jadi (nama_bsj, satuan, quantity, safety_stock) VALUES (?, ?, 0, ?)', [nama, satuan, safety], 'bsj_id');
      }

      if (potong) {
        const b = (await rows(c, 'SELECT nama_bahan, quantity, satuan FROM bahan WHERE bahan_id = ? FOR UPDATE', [bahanId]))[0];
        if (!b) throw new ApiError('Bahan baku tidak ditemukan', 404);
        if (Number(b.quantity) < qtyPakai) throw new ApiError(`Stok ${b.nama_bahan} cuma ${b.quantity} ${b.satuan}, tidak cukup untuk dipakai ${qtyPakai}`);
        await q(c, 'UPDATE bahan SET quantity = quantity - ? WHERE bahan_id = ?', [qtyPakai, bahanId]);
      }

      await q(c, 'UPDATE bahan_setengah_jadi SET quantity = quantity + ? WHERE bsj_id = ?', [qtyBuat, semiId]);
      if (await tableExists(c, 'produksi_semi_bahan')) {
        await q(c, 'INSERT INTO produksi_semi_bahan (semi_id, qty_dibuat, bahan_id, qty_bahan_pakai) VALUES (?, ?, ?, ?)', [
          semiId, qtyBuat, potong ? bahanId : null, potong ? qtyPakai : 0]);
      }
      return 'Produksi tersimpan, stok bahan setengah jadi bertambah' + (potong ? ' & bahan baku terpotong' : '');
    }
    case 'update_semi':
      await q(c, 'UPDATE bahan_setengah_jadi SET nama_bsj = ?, satuan = ?, quantity = ?, safety_stock = ? WHERE bsj_id = ?', [
        reqText(input, 'nama_bahan', 'Nama bahan'), reqText(input, 'satuan', 'Satuan'),
        Math.max(0, num(input, 'quantity')), Math.max(0, num(input, 'safety_stock', 2)), int(input.id)]);
      return 'Bahan setengah jadi diperbarui';
    case 'delete_semi':
      await q(c, 'DELETE FROM bahan_setengah_jadi WHERE bsj_id = ?', [int(input.id)]);
      return 'Bahan setengah jadi dihapus';

    // menu
    case 'add_menu': {
      const menuId = await insId('INSERT INTO menu (nama_menu, harga) VALUES (?, ?)', [
        reqText(input, 'nama_menu', 'Nama menu'), Math.max(0, num(input, 'harga'))], 'menu_id');

      const semiId = int(input.semi_id);
      const qtySemi = num(input, 'qty_semi', 1);
      if (semiId > 0 && (await tableExists(c, 'menu_bahan_setengah_jadi'))) {
        await q(c, 'INSERT INTO menu_bahan_setengah_jadi (menu_id, semi_id, qty_per_porsi) VALUES (?, ?, ?)', [menuId, semiId, qtySemi > 0 ? qtySemi : 1]);
      }

      const bahanId = int(input.bahan_id);
      const qtyBahan = num(input, 'qty_bahan');
      if (bahanId > 0 && qtyBahan > 0) {
        const satuan = await scalar(c, 'SELECT satuan FROM bahan WHERE bahan_id = ?', [bahanId]);
        if (satuan === false) throw new ApiError('Bahan baku tidak ditemukan', 404);
        await q(c, 'INSERT INTO menu_bahan (menu_id, bahan_id, quantity, satuan) VALUES (?, ?, ?, ?)', [menuId, bahanId, qtyBahan, satuan]);
      }
      return 'Menu tersimpan';
    }
    case 'update_menu':
      await q(c, 'UPDATE menu SET nama_menu = ?, harga = ? WHERE menu_id = ?', [
        reqText(input, 'nama_menu', 'Nama menu'), Math.max(0, num(input, 'harga')), int(input.menu_id)]);
      return 'Menu diperbarui (invoice lama tetap memakai harga saat transaksi)';
    case 'delete_menu':
      await q(c, 'DELETE FROM menu WHERE menu_id = ?', [int(input.menu_id)]);
      return 'Menu dihapus';

    // supply & opname
    case 'add_supply': {
      const qty = num(input, 'quantity');
      if (qty <= 0) throw new ApiError('Quantity supply harus lebih dari 0');
      const bahanId = int(input.bahan_id);
      await requireRow(c, 'SELECT 1 FROM bahan WHERE bahan_id = ?', [bahanId], 'Bahan tidak ditemukan');
      await q(c, 'INSERT INTO supply (supplier_id, bahan_id, quantity) VALUES (?, ?, ?)', [int(input.supplier_id), bahanId, qty]);
      await q(c, 'UPDATE bahan SET quantity = quantity + ? WHERE bahan_id = ?', [qty, bahanId]);
      return 'Supply tercatat & stok bahan bertambah';
    }
    case 'add_opname': {
      const bahanId = int(input.bahan_id);
      const akhir = num(input, 'stok_akhir', -1);
      if (akhir < 0) throw new ApiError('Stok akhir tidak boleh kosong atau negatif');
      const awal = await scalar(c, 'SELECT quantity FROM bahan WHERE bahan_id = ? FOR UPDATE', [bahanId]);
      if (awal === false) throw new ApiError('Bahan tidak ditemukan', 404);
      await q(c, 'INSERT INTO opname (bahan_id, stok_awal, stok_akhir, quantity) VALUES (?, ?, ?, ?)', [bahanId, awal, akhir, akhir - Number(awal)]);
      await q(c, 'UPDATE bahan SET quantity = ? WHERE bahan_id = ?', [akhir, bahanId]);
      return 'Opname tercatat & stok bahan diperbarui';
    }

    // invoice
    case 'create_invoice': {
      const items = normalizeItems(input.items);
      const id = await insId('INSERT INTO invoice (quantity, harga_total) VALUES (0, 0)', [], 'invoice_id');
      await insertSub(c, 'sub_invoice', 'invoice_id', id, items);
      await recalcInvoice(c, id);
      await applyStock(c, items, -1);
      return `Invoice #${id} berhasil dibuat & stok terpotong`;
    }
    case 'update_invoice': {
      const id = int(input.invoice_id);
      await requireRow(c, 'SELECT 1 FROM invoice WHERE invoice_id = ?', [id], 'Invoice tidak ditemukan');
      const items = normalizeItems(input.items);
      await applyStock(c, await invoiceItems(c, id), +1);
      await q(c, 'DELETE FROM sub_invoice WHERE invoice_id = ?', [id]);
      await insertSub(c, 'sub_invoice', 'invoice_id', id, items);
      await recalcInvoice(c, id);
      await applyStock(c, items, -1);
      return `Invoice #${id} diperbarui`;
    }
    case 'delete_invoice': {
      const id = int(input.invoice_id);
      await applyStock(c, await invoiceItems(c, id), +1);
      await q(c, 'DELETE FROM invoice WHERE invoice_id = ?', [id]);
      return `Invoice #${id} dihapus & stok dikembalikan`;
    }
    case 'add_payment': {
      const id = int(input.invoice_id);
      const harga = await scalar(c, 'SELECT harga_total FROM invoice WHERE invoice_id = ? FOR UPDATE', [id]);
      if (harga === false) throw new ApiError('Invoice tidak ditemukan', 404);
      if ((await scalar(c, 'SELECT 1 FROM payment WHERE invoice_id = ?', [id])) !== false) throw new ApiError('Invoice ini sudah dibayar');
      const total = num(input, 'total', Number(harga));
      if (total <= 0) throw new ApiError('Total bayar harus lebih dari 0');
      await q(c, 'INSERT INTO payment (invoice_id, metode, total) VALUES (?, ?, ?)', [id, trimStr(input.metode) || 'Cash', total]);
      return 'Pembayaran berhasil dicatat';
    }

    // PO
    case 'create_po': {
      const items = normalizeItems(input.items);
      const today = jakartaToday();
      const id = await insId('INSERT INTO sistem_po (tanggal_order, tanggal_pengambilan, quantity, no_telepon) VALUES (?, ?, 0, ?)', [
        input.tanggal_order || today, input.tanggal_pengambilan || today, reqText(input, 'no_telepon', 'Customer')], 'po_id');
      await insertSub(c, 'sub_po', 'po_id', id, items);
      await recalcPo(c, id);
      return `PO #${id} berhasil dibuat`;
    }
    case 'update_po': {
      const id = int(input.po_id);
      await requireRow(c, 'SELECT 1 FROM sistem_po WHERE po_id = ?', [id], 'PO tidak ditemukan');
      const items = normalizeItems(input.items);
      await q(c, 'DELETE FROM sub_po WHERE po_id = ?', [id]);
      await insertSub(c, 'sub_po', 'po_id', id, items);
      await recalcPo(c, id);
      return `PO #${id} diperbarui`;
    }
    case 'delete_po':
      await q(c, 'DELETE FROM sistem_po WHERE po_id = ?', [int(input.po_id)]);
      return 'PO dihapus';

    default:
      throw new ApiError('Action POST tidak dikenal');
  }
}

// ---------- entry point ----------
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const action = String(req.query.action || '');

  let input = req.body;
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch { input = {}; }
  }
  if (!input || typeof input !== 'object') input = {};

  let client = null;
  try {
    if (req.method === 'GET') {
      return res.status(200).json(await handleGet(pool, action, req.query));
    }
    if (req.method === 'POST') {
      client = await pool.connect();
      await client.query('BEGIN');
      const message = await handlePost(client, action, input);
      await client.query('COMMIT');
      return res.status(200).json({ ok: true, message });
    }
    throw new ApiError('Method tidak didukung', 405);
  } catch (e) {
    if (client) { try { await client.query('ROLLBACK'); } catch (_) {} }

    if (e instanceof ApiError) return res.status(e.status).json({ ok: false, message: e.message });

    // Error Postgres
    if (e.code === '23503') {
      const dipakai = /still referenced/i.test(e.detail || '');
      return res.status(400).json({
        ok: false,
        message: dipakai
          ? 'Data ini masih dipakai di data lain (mis. invoice/PO/supply), jadi tidak bisa dihapus.'
          : 'Data referensi tidak ditemukan (customer/supplier/bahan/menu yang dipilih tidak valid).',
      });
    }
    if (e.code === '23505') {
      return res.status(400).json({ ok: false, message: 'Data sudah ada (duplikat), misalnya no. telepon customer yang sama atau invoice sudah dibayar.' });
    }
    console.error(e);
    return res.status(500).json({ ok: false, message: 'Terjadi kesalahan server: ' + e.message });
  } finally {
    if (client) client.release();
  }
};
