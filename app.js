const SUPABASE_URL = 'https://tfcxnkeebdfwviaijgni.supabase.co';
const SUPABASE_KEY = 'sb_publishable_57V12X90kkjx_izwpcbLeA_w9OroR7U'; // ganti jika publishable key kamu berbeda
const REST_URL = `${SUPABASE_URL}/rest/v1`;

let state = {
  customers: [],
  suppliers: [],
  bahan: [],
  menu: [],
  menuBahan: [],
  invoices: [],
  payments: [],
  opname: [],
  pos: [],
};

function showAlert(message, type = 'success') {
  const el = document.getElementById('alert');
  el.textContent = message;
  el.className = `alert ${type}`;
  clearTimeout(showAlert._timer);
  showAlert._timer = setTimeout(() => {
    el.className = 'alert hidden';
  }, 4000);
}

function getHeaders(prefer = 'return=representation') {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    Prefer: prefer,
  };
}

async function sbGet(path) {
  const res = await fetch(`${REST_URL}/${path}`, {
    method: 'GET',
    headers: getHeaders(''),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.hint || `HTTP ${res.status}`);
  }
  return data;
}

async function sbPost(table, payload) {
  const res = await fetch(`${REST_URL}/${table}`, {
    method: 'POST',
    headers: getHeaders('return=representation'),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.details || `HTTP ${res.status}`);
  }
  return data;
}

async function sbPatch(path, payload) {
  const res = await fetch(`${REST_URL}/${path}`, {
    method: 'PATCH',
    headers: getHeaders('return=representation'),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.details || `HTTP ${res.status}`);
  }
  return data;
}

async function sbDelete(path) {
  const res = await fetch(`${REST_URL}/${path}`, {
    method: 'DELETE',
    headers: getHeaders('return=minimal'),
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

function menuOptionsHtml() {
  return state.menu
    .map(
      (m) =>
        `<option value="${m.menu_id}">${m.nama_menu} (Rp ${Number(m.harga).toLocaleString('id-ID')})</option>`
    )
    .join('');
}

function addItemRow(containerId) {
  const container = document.getElementById(containerId);
  const div = document.createElement('div');
  div.className = 'item-row';
  div.innerHTML = `
    <select class="item-menu" required>${menuOptionsHtml()}</select>
    <input type="number" class="item-qty" min="1" value="1" required />
    <button type="button" class="btn-danger remove-row">x</button>
  `;
  div.querySelector('.remove-row').addEventListener('click', () => div.remove());
  container.appendChild(div);
}

function collectRows(containerId) {
  const rows = [...document.querySelectorAll(`#${containerId} .item-row`)];
  return rows
    .map((r) => ({
      menu_id: Number(r.querySelector('.item-menu').value),
      quantity: Number(r.querySelector('.item-qty').value),
    }))
    .filter((r) => r.menu_id > 0 && r.quantity > 0);
}

function renderAll() {
  // Dropdowns
  document.getElementById('pay-invoice-select').innerHTML = state.invoices
    .map(
      (i) =>
        `<option value="${i.invoice_id}">Invoice #${i.invoice_id} - Rp ${Number(i.harga_total).toLocaleString('id-ID')}</option>`
    )
    .join('');

  document.getElementById('po-customer-select').innerHTML = state.customers
    .map(
      (c) =>
        `<option value="${c.no_telepon}">${c.nama_customer} (${c.no_telepon})</option>`
    )
    .join('');

  const bahanOpts = state.bahan
    .map(
      (b) =>
        `<option value="${b.bahan_id}">${b.nama_bahan} (${b.quantity} ${b.satuan})</option>`
    )
    .join('');
  document.getElementById('supply-bahan-select').innerHTML = bahanOpts;
  document.getElementById('opname-bahan-select').innerHTML = bahanOpts;
  document.getElementById('menu-bahan-select').innerHTML =
    `<option value="">-- Tanpa resep awal --</option>${bahanOpts}`;

  document.getElementById('supply-supplier-select').innerHTML = state.suppliers
    .map((s) => `<option value="${s.supplier_id}">${s.nama_supplier}</option>`)
    .join('');

  // Invoices (dengan tombol Detail & Edit khusus Kasir & Invoice)
  document.getElementById('tbl-invoices').innerHTML = state.invoices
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
        </td>
      </tr>
    `
    )
    .join('');

  // Payments
  document.getElementById('tbl-payments').innerHTML = state.payments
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
    .join('');

  // POs
  const customerMap = Object.fromEntries(
    state.customers.map((c) => [c.no_telepon, c.nama_customer])
  );
  document.getElementById('tbl-pos').innerHTML = state.pos
    .map(
      (p) => `
      <tr>
        <td>#${p.po_id}</td>
        <td>${customerMap[p.no_telepon] ?? p.no_telepon}</td>
        <td>${p.tanggal_order}</td>
        <td>${p.tanggal_pengambilan}</td>
        <td>${p.quantity}</td>
        <td><button type="button" class="btn-secondary" onclick="viewPoDetail(${p.po_id})">Detail</button></td>
      </tr>
    `
    )
    .join('');

  // Bahan & Opname
  document.getElementById('tbl-bahan').innerHTML = state.bahan
    .map(
      (b) =>
        `<tr><td>${b.bahan_id}</td><td>${b.nama_bahan}</td><td>${b.satuan}</td><td>${b.quantity}</td></tr>`
    )
    .join('');

  document.getElementById('tbl-opname').innerHTML = state.opname
    .map(
      (o) =>
        `<tr><td>#${o.opname_id}</td><td>${o.nama_bahan_cek ?? o.bahan_id}</td><td>${o.stok_awal ?? '-'}</td><td>${o.stok_akhir}</td><td>${o.quantity ?? '-'}</td></tr>`
    )
    .join('');

  // Master
  document.getElementById('tbl-menu').innerHTML = state.menu
    .map(
      (m) =>
        `<tr><td>${m.menu_id}</td><td>${m.nama_menu}</td><td>Rp ${Number(m.harga).toLocaleString('id-ID')}</td></tr>`
    )
    .join('');

  document.getElementById('tbl-customer').innerHTML = state.customers
    .map(
      (c) =>
        `<tr><td>${c.no_telepon}</td><td>${c.nama_customer}</td><td>${c.alamat ?? '-'}</td></tr>`
    )
    .join('');

  document.getElementById('tbl-supplier').innerHTML = state.suppliers
    .map(
      (s) =>
        `<tr><td>${s.supplier_id}</td><td>${s.nama_supplier}</td><td>${s.no_telepon}</td></tr>`
    )
    .join('');
}

window.editInvoice = async function (invoiceId) {
  const inv = state.invoices.find((i) => Number(i.invoice_id) === Number(invoiceId));
  if (!inv) return;

  const qtyInput = prompt(`Edit Total Qty untuk Invoice #${invoiceId}:`, inv.quantity);
  if (qtyInput === null) return;
  const quantity = Number(qtyInput);
  if (Number.isNaN(quantity) || quantity < 0) {
    return showAlert('Qty harus berupa angka 0 atau lebih', 'error');
  }

  const totalInput = prompt(`Edit Total Harga (Rp) untuk Invoice #${invoiceId}:`, inv.harga_total);
  if (totalInput === null) return;
  const hargaTotal = Number(totalInput);
  if (Number.isNaN(hargaTotal) || hargaTotal < 0) {
    return showAlert('Total harga harus berupa angka 0 atau lebih', 'error');
  }

  try {
    await sbPatch(`invoice?invoice_id=eq.${encodeURIComponent(invoiceId)}`, {
      quantity,
      harga_total: hargaTotal,
    });
    showAlert(`Invoice #${invoiceId} berhasil diperbarui`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal edit invoice: ${err.message}`, 'error');
  }
};

window.viewInvoiceDetail = async function (invoiceId) {
  try {
    const items = await sbGet(
      `sub_invoice?invoice_id=eq.${encodeURIComponent(invoiceId)}&select=*,menu(nama_menu)`
    );
    const box = document.getElementById('invoice-detail-box');
    box.classList.remove('hidden');
    const rows = (items || [])
      .map(
        (it) => `
      <li>
        ${it.menu?.nama_menu ?? `Menu #${it.menu_id}`} x ${it.quantity} = Rp ${Number(it.subtotal).toLocaleString('id-ID')}
        <button type="button" class="btn-secondary" onclick="editSubInvoice(${invoiceId}, ${it.menu_id}, ${it.quantity})">Edit Qty</button>
        <button type="button" class="btn-danger" onclick="deleteSubInvoice(${invoiceId}, ${it.menu_id})">Hapus</button>
      </li>
    `
      )
      .join('');
    box.innerHTML = `<strong>Detail Invoice #${invoiceId}</strong><ul>${rows || '<li>Kosong</li>'}</ul>`;
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.editSubInvoice = async function (invoiceId, menuId, currentQty) {
  const qtyInput = prompt('Ubah Quantity item ini:', currentQty);
  if (qtyInput === null) return;
  const quantity = Number(qtyInput);
  if (Number.isNaN(quantity) || quantity < 1) {
    return showAlert('Quantity minimal 1', 'error');
  }

  try {
    await sbPatch(
      `sub_invoice?invoice_id=eq.${encodeURIComponent(invoiceId)}&menu_id=eq.${encodeURIComponent(menuId)}`,
      { quantity }
    );
    showAlert('Item invoice diperbarui');
    await refreshData();
    await viewInvoiceDetail(invoiceId);
  } catch (err) {
    showAlert(`Gagal edit item invoice: ${err.message}`, 'error');
  }
};

window.deleteSubInvoice = async function (invoiceId, menuId) {
  try {
    await sbDelete(
      `sub_invoice?invoice_id=eq.${encodeURIComponent(invoiceId)}&menu_id=eq.${encodeURIComponent(menuId)}`
    );
    showAlert('Item invoice dihapus & stok/total diperbarui');
    await refreshData();
    await viewInvoiceDetail(invoiceId);
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.viewPoDetail = async function (poId) {
  try {
    const items = await sbGet(
      `sub_po?po_id=eq.${encodeURIComponent(poId)}&select=*,menu(nama_menu)`
    );
    const box = document.getElementById('po-detail-box');
    box.classList.remove('hidden');
    const rows = (items || [])
      .map(
        (it) =>
          `<li>${it.menu?.nama_menu ?? `Menu #${it.menu_id}`} x ${it.quantity} = Rp ${Number(it.subtotal).toLocaleString('id-ID')}</li>`
      )
      .join('');
    box.innerHTML = `<strong>Detail PO #${poId}</strong><ul>${rows || '<li>Kosong</li>'}</ul>`;
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

async function refreshData() {
  try {
    const [customers, suppliers, bahan, menu, menuBahan, invoices, payments, opname, pos] =
      await Promise.all([
        sbGet('customer?select=*&order=nama_customer.asc'),
        sbGet('supplier?select=*&order=supplier_id.asc'),
        sbGet('bahan?select=*&order=bahan_id.asc'),
        sbGet('menu?select=*&order=menu_id.asc'),
        sbGet('menu_bahan?select=*'),
        sbGet('invoice?select=*&order=invoice_id.desc'),
        sbGet('payment?select=*&order=payment_id.desc'),
        sbGet('opname?select=*&order=opname_id.desc'),
        sbGet('sistem_po?select=*&order=po_id.desc'),
      ]);

    state = {
      customers,
      suppliers,
      bahan,
      menu,
      menuBahan,
      invoices,
      payments,
      opname,
      pos,
    };
    renderAll();
  } catch (err) {
    showAlert(`Gagal memuat data Supabase: ${err.message}`, 'error');
  }
}

// Navigasi tab
document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// Tambah baris item invoice & PO
document.getElementById('btn-add-inv-row').addEventListener('click', () => addItemRow('invoice-items'));
document.getElementById('btn-add-po-row').addEventListener('click', () => addItemRow('po-items'));

// Submit Invoice Baru + Sub Invoice
document.getElementById('form-invoice').addEventListener('submit', async (e) => {
  e.preventDefault();
  const items = collectRows('invoice-items');
  if (!items.length) return showAlert('Pilih minimal 1 menu', 'error');

  try {
    const [createdInvoice] = await sbPost('invoice', {
      harga_total: 0,
      quantity: 0,
    });

    for (const it of items) {
      await sbPost('sub_invoice', {
        invoice_id: createdInvoice.invoice_id,
        menu_id: it.menu_id,
        quantity: it.quantity,
      });
    }

    showAlert(`Invoice #${createdInvoice.invoice_id} berhasil disimpan`);
    document.getElementById('invoice-items').innerHTML = '';
    addItemRow('invoice-items');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit Payment
document.getElementById('form-payment').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const invoiceId = Number(raw.invoice_ID || raw.invoice_id);
  const inv = state.invoices.find((i) => Number(i.invoice_id) === invoiceId);
  const totalBayar =
    raw.total !== undefined && String(raw.total).trim() !== ''
      ? Number(raw.total)
      : Number(inv?.harga_total ?? 0);

  try {
    await sbPost('payment', {
      invoice_id: invoiceId,
      metode: raw.metode,
      total: totalBayar,
    });
    showAlert('Pembayaran berhasil dicatat');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit PO Baru + Sub PO
document.getElementById('form-po').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const items = collectRows('po-items');
  if (!items.length) return showAlert('Pilih minimal 1 menu untuk PO', 'error');

  const totalQty = items.reduce((acc, it) => acc + Number(it.quantity), 0);

  try {
    const [createdPo] = await sbPost('sistem_po', {
      no_telepon: raw.no_telepon,
      tanggal_order: raw.tanggal_order,
      tanggal_pengambilan: raw.tanggal_pengambilan,
      quantity: totalQty,
    });

    for (const it of items) {
      await sbPost('sub_po', {
        po_id: createdPo.po_id,
        menu_id: it.menu_id,
        quantity: it.quantity,
      });
    }

    showAlert(`PO #${createdPo.po_id} berhasil disimpan`);
    document.getElementById('po-items').innerHTML = '';
    addItemRow('po-items');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit Bahan
document.getElementById('form-bahan').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('bahan', {
      nama_bahan: raw.nama_bahan,
      satuan: raw.satuan,
      quantity: Number(raw.quantity || 0),
    });
    showAlert('Bahan berhasil ditambahkan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit Supply
document.getElementById('form-supply').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('supply', {
      supplier_id: Number(raw.supplier_id),
      bahan_id: Number(raw.bahan_id),
      quantity: Number(raw.quantity),
    });
    showAlert('Supply berhasil dicatat');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit Opname
document.getElementById('form-opname').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('opname', {
      bahan_id: Number(raw.bahan_id),
      stok_akhir: Number(raw.stok_akhir),
    });
    showAlert('Stock opname berhasil disimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit Menu & Resep Awal
document.getElementById('form-menu').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    const [createdMenu] = await sbPost('menu', {
      nama_menu: raw.nama_menu,
      harga: Number(raw.harga),
    });

    const bahanId = Number(raw.bahan_id);
    const qtyBahan = Number(raw.qty_bahan || 0);
    if (bahanId > 0 && qtyBahan > 0) {
      const bahanObj = state.bahan.find((b) => Number(b.bahan_id) === bahanId);
      await sbPost('menu_bahan', {
        menu_id: createdMenu.menu_id,
        bahan_id: bahanId,
        quantity: qtyBahan,
        satuan: bahanObj?.satuan || 'unit',
      });
    }

    showAlert('Menu berhasil disimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit Customer
document.getElementById('form-customer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('customer', {
      no_telepon: raw.no_telepon,
      nama_customer: raw.nama_customer,
      alamat: raw.alamat || null,
    });
    showAlert('Customer berhasil disimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Submit Supplier
document.getElementById('form-supplier').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    await sbPost('supplier', {
      nama_supplier: raw.nama_supplier,
      no_telepon: raw.no_telepon,
      alamat: raw.alamat || null,
    });
    showAlert('Supplier berhasil disimpan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Inisialisasi awal
(async () => {
  await refreshData();
  addItemRow('invoice-items');
  addItemRow('po-items');
})();
