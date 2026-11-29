const SUPABASE_URL = 'https://tfcxnkeebdfwviaijgni.supabase.co';
const SUPABASE_KEY = 'sb_publishable_57V12X90kkjx_izwpcbLeA_w9OroR7U';
const REST_URL = `${SUPABASE_URL}/rest/v1`;

let state = {
  customers: [],
  suppliers: [],
  bahan: [],
  semiBahan: [],
  menu: [],
  invoices: [],
  payments: [],
  opname: [],
  pos: [],
};

// Navigasi tab
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-btn');
  if (!btn) return;
  const tabName = btn.dataset.tab;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${tabName}`));
});

function showAlert(msg, type = 'success') {
  const el = document.getElementById('alert');
  el.textContent = msg;
  el.className = `alert ${type}`;
  clearTimeout(showAlert._timer);
  showAlert._timer = setTimeout(() => {
    el.className = 'alert hidden';
  }, 4000);
}

function setHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

function headers(prefer = 'return=representation') {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    Prefer: prefer,
  };
}

async function sbGet(path) {
  const res = await fetch(`${REST_URL}/${path}`, { headers: headers('') });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
  return data;
}

async function sbPost(table, body) {
  const res = await fetch(`${REST_URL}/${table}`, {
    method: 'POST',
    headers: headers('return=representation'),
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
  return data;
}

async function sbPatch(path, body) {
  const res = await fetch(`${REST_URL}/${path}`, {
    method: 'PATCH',
    headers: headers('return=representation'),
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
  return data;
}

async function sbDelete(path) {
  const res = await fetch(`${REST_URL}/${path}`, {
    method: 'DELETE',
    headers: headers('return=minimal'),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      msg = err.message || msg;
    } catch (_) {}
    throw new Error(msg);
  }
}

function renderSafetyAlert() {
  const box = document.getElementById('safety-alert-box');
  const warnings = [];

  for (const s of state.semiBahan) {
    const stok = Number(s.quantity ?? 0);
    const safety = Number(s.safety_stock ?? 0);
    if (safety > 0 && stok <= safety) {
      warnings.push(`${s.nama_bahan} (tinggal ${stok} ${s.satuan})`);
    }
  }

  for (const b of state.bahan) {
    const stok = Number(b.quantity ?? 0);
    const safety = Number(b.safety_stock ?? 0);
    if (safety > 0 && stok <= safety) {
      warnings.push(`${b.nama_bahan} (tinggal ${stok} ${b.satuan})`);
    }
  }

  if (!warnings.length) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }

  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="safety-title">Peringatan, bahan mau habis!!!</div>
    <ul class="safety-list">${warnings.map((w) => `<li>- ${w}</li>`).join('')}</ul>
  `;
}

function menuOptionsHtml() {
  return state.menu
    .map((m) => `<option value="${m.menu_id}">${m.nama_menu} (Rp ${Number(m.harga).toLocaleString('id-ID')})</option>`)
    .join('');
}

function addItemRow(containerId) {
  const container = document.getElementById(containerId);
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = `
    <select class="item-menu" required>${menuOptionsHtml()}</select>
    <input type="number" class="item-qty" min="1" value="1" required />
    <button type="button" class="btn-danger remove-row">x</button>
  `;
  row.querySelector('.remove-row').addEventListener('click', () => row.remove());
  container.appendChild(row);
}

function collectRows(containerId) {
  return [...document.querySelectorAll(`#${containerId} .item-row`)]
    .map((r) => ({
      menu_id: Number(r.querySelector('.item-menu').value),
      quantity: Number(r.querySelector('.item-qty').value),
    }))
    .filter((r) => r.menu_id > 0 && r.quantity > 0);
}

function renderAll() {
  renderSafetyAlert();

  setHtml(
    'pay-invoice-select',
    state.invoices
      .map((i) => `<option value="${i.invoice_id}">Invoice #${i.invoice_id} - Rp ${Number(i.harga_total).toLocaleString('id-ID')}</option>`)
      .join('')
  );

  setHtml(
    'po-customer-select',
    state.customers
      .map((c) => `<option value="${c.no_telepon}">${c.nama_customer} (${c.no_telepon})</option>`)
      .join('')
  );

  const bahanOpts = state.bahan
    .map((b) => `<option value="${b.bahan_id}">${b.nama_bahan} (${b.quantity} ${b.satuan})</option>`)
    .join('');
  setHtml('supply-bahan-select', bahanOpts);
  setHtml('opname-bahan-select', bahanOpts);
  setHtml('menu-bahan-select', `<option value="">-- Tanpa bahan baku --</option>${bahanOpts}`);
  setHtml('semi-bahan-baku-select', `<option value="">-- Tidak potong bahan baku --</option>${bahanOpts}`);

  const semiOpts = state.semiBahan
    .map((s) => `<option value="${s.id}">${s.nama_bahan} (${s.quantity} ${s.satuan})</option>`)
    .join('');
  setHtml('semi-existing-select', `<option value="">-- Baru --</option>${semiOpts}`);
  setHtml('menu-semi-select', `<option value="">-- Tanpa bahan setengah jadi --</option>${semiOpts}`);

  setHtml(
    'supply-supplier-select',
    state.suppliers
      .map((s) => `<option value="${s.supplier_id}">${s.nama_supplier}</option>`)
      .join('')
  );

  setHtml(
    'tbl-invoices',
    state.invoices
      .map(
        (i) => `
      <tr>
        <td>#${i.invoice_id}</td>
        <td>${i.tanggal_invoice}</td>
        <td>${i.quantity}</td>
        <td>Rp ${Number(i.harga_total).toLocaleString('id-ID')}</td>
        <td>
          <button type="button" class="btn-secondary" onclick="viewInvoiceDetail(${i.invoice_id})">Detail</button>
          <button type="button" class="btn-primary" onclick="editInvoice(${i.invoice_id})">Edit</button>
          <button type="button" class="btn-danger" onclick="deleteInvoice(${i.invoice_id})">Hapus</button>
        </td>
      </tr>
    `
      )
      .join('')
  );

  setHtml(
    'tbl-payments',
    state.payments
      .map(
        (p) => `
      <tr>
        <td>#${p.payment_id}</td>
        <td>#${p.invoice_id}</td>
        <td>${p.metode}</td>
        <td>Rp ${Number(p.total).toLocaleString('id-ID')}</td>
        <td>${p.tanggal}</td>
      </tr>
    `
      )
      .join('')
  );

  const custMap = Object.fromEntries(state.customers.map((c) => [c.no_telepon, c.nama_customer]));
  setHtml(
    'tbl-pos',
    state.pos
      .map(
        (p) => `
      <tr>
        <td>#${p.po_id}</td>
        <td>${custMap[p.no_telepon] ?? p.no_telepon}</td>
        <td>${p.tanggal_order}</td>
        <td>${p.tanggal_pengambilan}</td>
        <td>${p.quantity}</td>
        <td><button type="button" class="btn-secondary" onclick="viewPoDetail(${p.po_id})">Detail</button></td>
      </tr>
    `
      )
      .join('')
  );

  setHtml(
    'tbl-bahan',
    state.bahan
      .map((b) => {
        const safety = Number(b.safety_stock ?? 0);
        const low = safety > 0 && Number(b.quantity) <= safety;
        return `
      <tr class="${low ? 'row-danger' : ''}">
        <td>${b.bahan_id}</td>
        <td>${b.nama_bahan}</td>
        <td>${b.satuan}</td>
        <td>${b.quantity}</td>
        <td>${safety}</td>
        <td>
          <button type="button" class="btn-secondary" onclick="editBahan(${b.bahan_id})">Edit</button>
          <button type="button" class="btn-danger" onclick="deleteBahan(${b.bahan_id})">Hapus</button>
        </td>
      </tr>
    `;
      })
      .join('')
  );

  setHtml(
    'tbl-opname',
    state.opname
      .map((o) => `<tr><td>#${o.opname_id}</td><td>${o.nama_bahan_cek ?? o.bahan_id}</td><td>${o.stok_awal ?? '-'}</td><td>${o.stok_akhir}</td><td>${o.quantity ?? '-'}</td></tr>`)
      .join('')
  );

  setHtml(
    'tbl-semi-bahan',
    state.semiBahan
      .map((s) => {
        const safety = Number(s.safety_stock ?? 0);
        const low = safety > 0 && Number(s.quantity) <= safety;
        return `
      <tr class="${low ? 'row-danger' : ''}">
        <td>${s.id}</td>
        <td>${s.nama_bahan}</td>
        <td>${s.satuan}</td>
        <td>${s.quantity}</td>
        <td>${safety}</td>
        <td>
          <button type="button" class="btn-secondary" onclick="editSemi(${s.id})">Edit</button>
          <button type="button" class="btn-danger" onclick="deleteSemi(${s.id})">Hapus</button>
        </td>
      </tr>
    `;
      })
      .join('')
  );

  setHtml(
    'tbl-menu',
    state.menu
      .map((m) => `<tr><td>${m.menu_id}</td><td>${m.nama_menu}</td><td>Rp ${Number(m.harga).toLocaleString('id-ID')}</td></tr>`)
      .join('')
  );

  setHtml(
    'tbl-customer',
    state.customers
      .map((c) => `<tr><td>${c.no_telepon}</td><td>${c.nama_customer}</td><td>${c.alamat ?? '-'}</td></tr>`)
      .join('')
  );

  setHtml(
    'tbl-supplier',
    state.suppliers
      .map((s) => `<tr><td>${s.supplier_id}</td><td>${s.nama_supplier}</td><td>${s.no_telepon}</td></tr>`)
      .join('')
  );
}

window.editInvoice = async function (invoiceId) {
  const inv = state.invoices.find((i) => Number(i.invoice_id) === Number(invoiceId));
  if (!inv) return;

  const qtyInput = prompt(`Edit Total Qty Invoice #${invoiceId}:`, inv.quantity);
  if (qtyInput === null) return;
  const quantity = Number(qtyInput);
  if (Number.isNaN(quantity) || quantity < 0) {
    return showAlert('Qty harus berupa angka 0 atau lebih', 'error');
  }

  const totalInput = prompt(`Edit Total Harga (Rp) Invoice #${invoiceId}:`, inv.harga_total);
  if (totalInput === null) return;
  const harga_total = Number(totalInput);
  if (Number.isNaN(harga_total) || harga_total < 0) {
    return showAlert('Total harga harus berupa angka 0 atau lebih', 'error');
  }

  try {
    await sbPatch(`invoice?invoice_id=eq.${invoiceId}`, { quantity, harga_total });
    showAlert(`Invoice #${invoiceId} berhasil diedit`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal edit invoice: ${err.message}`, 'error');
  }
};

window.deleteInvoice = async function (invoiceId) {
  if (!confirm(`Yakin hapus Invoice #${invoiceId}? Item dan pembayaran terkait juga akan dihapus.`)) return;
  try {
    await sbDelete(`payment?invoice_id=eq.${invoiceId}`).catch(() => {});
    await sbDelete(`sub_invoice?invoice_id=eq.${invoiceId}`).catch(() => {});
    await sbDelete(`invoice?invoice_id=eq.${invoiceId}`);
    showAlert(`Invoice #${invoiceId} berhasil dihapus`);
    const box = document.getElementById('invoice-detail-box');
    if (box) box.classList.add('hidden');
    await refreshData();
  } catch (err) {
    showAlert(`Gagal hapus invoice: ${err.message}`, 'error');
  }
};

// Auto-isi form produksi jika pilih bahan setengah jadi yang sudah ada
document.getElementById('semi-existing-select')?.addEventListener('change', (e) => {
  const found = state.semiBahan.find((s) => String(s.id) === String(e.target.value));
  if (!found) return;
  document.getElementById('semi-nama-input').value = found.nama_bahan;
  document.getElementById('semi-satuan-input').value = found.satuan;
  document.getElementById('semi-safety-input').value = Number(found.safety_stock ?? 0);
});

// Produksi bahan setengah jadi -> trigger DB nambah stok semi & potong bahan baku
document.getElementById('form-produksi-semi')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const existingId = document.getElementById('semi-existing-select').value;
  const namaBahan = String(raw.nama_bahan).trim();
  const satuan = String(raw.satuan).trim();
  const qtyDibuat = Number(raw.qty_dibuat);
  const safetyStock = Number(raw.safety_stock || 0);
  const bahanId = Number(raw.bahan_id || 0);
  const qtyBahanPakai = Number(raw.qty_bahan_pakai || 0);

  if (bahanId > 0 && qtyBahanPakai > 0) {
    const bahanObj = state.bahan.find((b) => Number(b.bahan_id) === bahanId);
    if (bahanObj && Number(bahanObj.quantity) < qtyBahanPakai) {
      return showAlert(`Stok ${bahanObj.nama_bahan} cuma ${bahanObj.quantity} ${bahanObj.satuan}`, 'error');
    }
  }

  try {
    let semiId = existingId ? Number(existingId) : null;
    if (!semiId) {
      const sameName = state.semiBahan.find((s) => s.nama_bahan.toLowerCase() === namaBahan.toLowerCase());
      if (sameName) {
        semiId = sameName.id;
        await sbPatch(`bahan_setengah_jadi?id=eq.${semiId}`, {
          nama_bahan: namaBahan,
          satuan,
          safety_stock: safetyStock,
        });
      } else {
        const [created] = await sbPost('bahan_setengah_jadi', {
          nama_bahan: namaBahan,
          satuan,
          quantity: 0,
          safety_stock: safetyStock,
        });
        semiId = created.id;
      }
    } else {
      await sbPatch(`bahan_setengah_jadi?id=eq.${semiId}`, {
        nama_bahan: namaBahan,
        satuan,
        safety_stock: safetyStock,
      });
    }

    await sbPost('produksi_semi_bahan', {
      semi_id: semiId,
      qty_dibuat: qtyDibuat,
      bahan_id: bahanId > 0 && qtyBahanPakai > 0 ? bahanId : null,
      qty_bahan_pakai: bahanId > 0 && qtyBahanPakai > 0 ? qtyBahanPakai : 0,
    });

    showAlert('Produksi bahan setengah jadi tersimpan & stok terupdate');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

window.editBahan = async function (id) {
  const b = state.bahan.find((x) => Number(x.bahan_id) === Number(id));
  if (!b) return;
  const nama_bahan = prompt('Nama bahan:', b.nama_bahan);
  if (!nama_bahan?.trim()) return;
  const satuan = prompt('Satuan:', b.satuan);
  if (!satuan?.trim()) return;
  const quantity = Number(prompt('Stok:', b.quantity));
  const safety_stock = Number(prompt('Safety stock:', b.safety_stock ?? 0));
  if ([quantity, safety_stock].some((n) => Number.isNaN(n) || n < 0)) return;

  try {
    await sbPatch(`bahan?bahan_id=eq.${id}`, { nama_bahan: nama_bahan.trim(), satuan: satuan.trim(), quantity, safety_stock });
    showAlert('Bahan baku diperbarui');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.deleteBahan = async function (id) {
  if (!confirm('Hapus bahan baku ini?')) return;
  try {
    await sbDelete(`bahan?bahan_id=eq.${id}`);
    showAlert('Bahan baku dihapus');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.editSemi = async function (id) {
  const s = state.semiBahan.find((x) => Number(x.id) === Number(id));
  if (!s) return;
  const nama_bahan = prompt('Nama bahan setengah jadi:', s.nama_bahan);
  if (!nama_bahan?.trim()) return;
  const satuan = prompt('Satuan:', s.satuan);
  if (!satuan?.trim()) return;
  const quantity = Number(prompt('Stok:', s.quantity));
  const safety_stock = Number(prompt('Safety stock:', s.safety_stock ?? 0));
  if ([quantity, safety_stock].some((n) => Number.isNaN(n) || n < 0)) return;

  try {
    await sbPatch(`bahan_setengah_jadi?id=eq.${id}`, { nama_bahan: nama_bahan.trim(), satuan: satuan.trim(), quantity, safety_stock });
    showAlert('Bahan setengah jadi diperbarui');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.deleteSemi = async function (id) {
  if (!confirm('Hapus bahan setengah jadi ini?')) return;
  try {
    await sbDelete(`bahan_setengah_jadi?id=eq.${id}`);
    showAlert('Bahan setengah jadi dihapus');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.viewInvoiceDetail = async function (invoiceId) {
  try {
    const items = await sbGet(`sub_invoice?invoice_id=eq.${invoiceId}&select=*,menu(nama_menu)`);
    const box = document.getElementById('invoice-detail-box');
    box.classList.remove('hidden');
    box.innerHTML = `<strong>Detail Invoice #${invoiceId}</strong><ul>${
      items.map((it) => `<li>${it.menu?.nama_menu ?? it.menu_id} x ${it.quantity} = Rp ${Number(it.subtotal).toLocaleString('id-ID')}</li>`).join('') || '<li>Kosong</li>'
    }</ul>`;
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.viewPoDetail = async function (poId) {
  try {
    const items = await sbGet(`sub_po?po_id=eq.${poId}&select=*,menu(nama_menu)`);
    const box = document.getElementById('po-detail-box');
    box.classList.remove('hidden');
    box.innerHTML = `<strong>Detail PO #${poId}</strong><ul>${
      items.map((it) => `<li>${it.menu?.nama_menu ?? it.menu_id} x ${it.quantity} = Rp ${Number(it.subtotal).toLocaleString('id-ID')}</li>`).join('') || '<li>Kosong</li>'
    }</ul>`;
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

async function refreshData() {
  try {
    const [customers, suppliers, bahan, semiBahan, menu, invoices, payments, opname, pos] = await Promise.all([
      sbGet('customer?select=*&order=nama_customer.asc'),
      sbGet('supplier?select=*&order=supplier_id.asc'),
      sbGet('bahan?select=*&order=bahan_id.asc'),
      sbGet('bahan_setengah_jadi?select=*&order=id.asc'),
      sbGet('menu?select=*&order=menu_id.asc'),
      sbGet('invoice?select=*&order=invoice_id.desc'),
      sbGet('payment?select=*&order=payment_id.desc'),
      sbGet('opname?select=*&order=opname_id.desc'),
      sbGet('sistem_po?select=*&order=po_id.desc'),
    ]);

    state = { customers, suppliers, bahan, semiBahan, menu, invoices, payments, opname, pos };
    renderAll();
  } catch (err) {
    showAlert(`Gagal memuat data: ${err.message}`, 'error');
  }
}

document.getElementById('btn-add-inv-row').addEventListener('click', () => addItemRow('invoice-items'));
document.getElementById('btn-add-po-row').addEventListener('click', () => addItemRow('po-items'));

document.getElementById('form-invoice').addEventListener('submit', async (e) => {
  e.preventDefault();
  const items = collectRows('invoice-items');
  if (!items.length) return showAlert('Pilih minimal 1 menu', 'error');

  try {
    const [inv] = await sbPost('invoice', { harga_total: 0, quantity: 0 });
    for (const it of items) {
      await sbPost('sub_invoice', {
        invoice_id: inv.invoice_id,
        menu_id: it.menu_id,
        quantity: it.quantity,
      });
    }
    showAlert(`Invoice #${inv.invoice_id} berhasil disimpan`);
    setHtml('invoice-items', '');
    addItemRow('invoice-items');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-payment').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const invoiceId = Number(raw.invoice_id);
  const inv = state.invoices.find((i) => Number(i.invoice_id) === invoiceId);
  const total = raw.total !== '' ? Number(raw.total) : Number(inv?.harga_total ?? 0);

  try {
    await sbPost('payment', { invoice_id: invoiceId, metode: raw.metode, total });
    showAlert('Pembayaran tersimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-po').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const items = collectRows('po-items');
  if (!items.length) return showAlert('Pilih minimal 1 menu untuk PO', 'error');

  try {
    const totalQty = items.reduce((s, x) => s + x.quantity, 0);
    const [po] = await sbPost('sistem_po', {
      no_telepon: raw.no_telepon,
      tanggal_order: raw.tanggal_order,
      tanggal_pengambilan: raw.tanggal_pengambilan,
      quantity: totalQty,
    });
    for (const it of items) {
      await sbPost('sub_po', { po_id: po.po_id, menu_id: it.menu_id, quantity: it.quantity });
    }
    showAlert(`PO #${po.po_id} tersimpan`);
    setHtml('po-items', '');
    addItemRow('po-items');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-bahan').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('bahan', {
      nama_bahan: raw.nama_bahan,
      satuan: raw.satuan,
      quantity: Number(raw.quantity || 0),
      safety_stock: Number(raw.safety_stock || 0),
    });
    showAlert('Bahan baku tersimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-supply').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('supply', {
      supplier_id: Number(raw.supplier_id),
      bahan_id: Number(raw.bahan_id),
      quantity: Number(raw.quantity),
    });
    showAlert('Supply tersimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-opname').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('opname', {
      bahan_id: Number(raw.bahan_id),
      stok_akhir: Number(raw.stok_akhir),
    });
    showAlert('Opname tersimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-menu').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    const [createdMenu] = await sbPost('menu', {
      nama_menu: raw.nama_menu,
      harga: Number(raw.harga),
    });

    const semiId = Number(raw.semi_id || 0);
    const qtySemi = Number(raw.qty_semi || 1);
    if (semiId > 0) {
      await sbPost('menu_bahan_setengah_jadi', {
        menu_id: createdMenu.menu_id,
        semi_id: semiId,
        qty_per_porsi: qtySemi > 0 ? qtySemi : 1,
      });
    }

    const bahanId = Number(raw.bahan_id || 0);
    const qtyBahan = Number(raw.qty_bahan || 0);
    if (bahanId > 0 && qtyBahan > 0) {
      const b = state.bahan.find((x) => Number(x.bahan_id) === bahanId);
      await sbPost('menu_bahan', {
        menu_id: createdMenu.menu_id,
        bahan_id: bahanId,
        quantity: qtyBahan,
        satuan: b?.satuan || 'unit',
      });
    }

    showAlert('Menu tersimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-customer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('customer', {
      no_telepon: raw.no_telepon,
      nama_customer: raw.nama_customer,
      alamat: raw.alamat || null,
    });
    showAlert('Customer tersimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-supplier').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('supplier', {
      nama_supplier: raw.nama_supplier,
      no_telepon: raw.no_telepon,
      alamat: raw.alamat || null,
    });
    showAlert('Supplier tersimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

(async () => {
  try {
    await refreshData();
  } finally {
    addItemRow('invoice-items');
    addItemRow('po-items');
  }
})();
