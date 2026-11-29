const API = 'api.php';
let state = {
  customers: [],
  suppliers: [],
  bahan: [],
  menu: [],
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

async function apiGet(action, params = {}) {
  const qs = new URLSearchParams({ action, ...params }).toString();
  const res = await fetch(`${API}?${qs}`);
  return res.json();
}

async function apiPost(action, payload = {}) {
  const res = await fetch(`${API}?action=${encodeURIComponent(action)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

function menuOptionsHtml() {
  return state.menu
    .map((m) => `<option value="${m.menu_ID}">${m.nama_menu} (Rp ${Number(m.harga).toLocaleString('id-ID')})</option>`)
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
  return rows.map((r) => ({
    menu_id: Number(r.querySelector('.item-menu').value),
    quantity: Number(r.querySelector('.item-qty').value),
  }));
}

function renderAll() {
  // Dropdowns
  document.getElementById('pay-invoice-select').innerHTML = state.invoices
    .map((i) => `<option value="${i.invoice_ID}">Invoice #${i.invoice_ID} - Rp ${Number(i.harga_total).toLocaleString('id-ID')}</option>`)
    .join('');

  document.getElementById('po-customer-select').innerHTML = state.customers
    .map((c) => `<option value="${c.no_telepon}">${c.nama_customer} (${c.no_telepon})</option>`)
    .join('');

  const bahanOpts = state.bahan
    .map((b) => `<option value="${b.bahan_ID}">${b.nama_bahan} (${b.quantity} ${b.satuan})</option>`)
    .join('');
  document.getElementById('supply-bahan-select').innerHTML = bahanOpts;
  document.getElementById('opname-bahan-select').innerHTML = bahanOpts;
  document.getElementById('menu-bahan-select').innerHTML = `<option value="">-- Tanpa resep awal --</option>${bahanOpts}`;

  document.getElementById('supply-supplier-select').innerHTML = state.suppliers
    .map((s) => `<option value="${s.supplier_id}">${s.nama_supplier}</option>`)
    .join('');

  // Invoices
  document.getElementById('tbl-invoices').innerHTML = state.invoices
    .map((i) => `
      <tr>
        <td>#${i.invoice_ID}</td>
        <td>${i.tanggal_invoice}</td>
        <td>${i.quantity}</td>
        <td>Rp ${Number(i.harga_total).toLocaleString('id-ID')}</td>
        <td><button class="btn-secondary" onclick="viewInvoiceDetail(${i.invoice_ID})">Detail</button></td>
      </tr>
    `).join('');

  // Payments
  document.getElementById('tbl-payments').innerHTML = state.payments
    .map((p) => `
      <tr>
        <td>#${p.payment_ID}</td>
        <td>#${p.invoice_ID}</td>
        <td>${p.metode}</td>
        <td>Rp ${Number(p.total).toLocaleString('id-ID')}</td>
        <td>${p.tanggal}</td>
      </tr>
    `).join('');

  // POs
  document.getElementById('tbl-pos').innerHTML = state.pos
    .map((p) => `
      <tr>
        <td>#${p.PO_ID}</td>
        <td>${p.nama_customer}</td>
        <td>${p.tanggal_order}</td>
        <td>${p.tanggal_pengambilan}</td>
        <td>${p.quantity}</td>
        <td><button class="btn-secondary" onclick="viewPoDetail(${p.PO_ID})">Detail</button></td>
      </tr>
    `).join('');

  // Bahan & Opname
  document.getElementById('tbl-bahan').innerHTML = state.bahan
    .map((b) => `<tr><td>${b.bahan_ID}</td><td>${b.nama_bahan}</td><td>${b.satuan}</td><td>${b.quantity}</td></tr>`)
    .join('');

  document.getElementById('tbl-opname').innerHTML = state.opname
    .map((o) => `<tr><td>#${o.opname_ID}</td><td>${o.nama_bahan_cek ?? o.bahan_id}</td><td>${o.stok_awal}</td><td>${o.stok_akhir}</td><td>${o.quantity}</td></tr>`)
    .join('');

  // Master
  document.getElementById('tbl-menu').innerHTML = state.menu
    .map((m) => `<tr><td>${m.menu_ID}</td><td>${m.nama_menu}</td><td>Rp ${Number(m.harga).toLocaleString('id-ID')}</td></tr>`)
    .join('');

  document.getElementById('tbl-customer').innerHTML = state.customers
    .map((c) => `<tr><td>${c.no_telepon}</td><td>${c.nama_customer}</td><td>${c.alamat ?? '-'}</td></tr>`)
    .join('');

  document.getElementById('tbl-supplier').innerHTML = state.suppliers
    .map((s) => `<tr><td>${s.supplier_ID}</td><td>${s.nama_supplier}</td><td>${s.no_telepon}</td></tr>`)
    .join('');
}

window.viewInvoiceDetail = async function (invoiceId) {
  const data = await apiGet('invoice_detail', { invoice_id: invoiceId });
  const box = document.getElementById('invoice-detail-box');
  box.classList.remove('hidden');
  const rows = (data.items || [])
    .map((it) => `
      <li>
        ${it.nama_menu} x ${it.quantity} = Rp ${Number(it.subtotal).toLocaleString('id-ID')}
        <button class="btn-danger" onclick="deleteSubInvoice(${invoiceId}, ${it.menu_id})">Hapus</button>
      </li>
    `).join('');
  box.innerHTML = `<strong>Detail Invoice #${invoiceId}</strong><ul>${rows || '<li>Kosong</li>'}</ul>`;
};

window.deleteSubInvoice = async function (invoiceId, menuId) {
  const res = await apiPost('delete_sub_invoice', { invoice_id: invoiceId, menu_id: menuId });
  if (!res.ok) return showAlert(res.message, 'error');
  showAlert(res.message);
  await refreshData();
  viewInvoiceDetail(invoiceId);
};

window.viewPoDetail = async function (poId) {
  const data = await apiGet('po_detail', { po_id: poId });
  const box = document.getElementById('po-detail-box');
  box.classList.remove('hidden');
  const rows = (data.items || [])
    .map((it) => `<li>${it.nama_menu} x ${it.quantity} = Rp ${Number(it.subtotal).toLocaleString('id-ID')}</li>`)
    .join('');
  box.innerHTML = `<strong>Detail PO #${poId}</strong><ul>${rows || '<li>Kosong</li>'}</ul>`;
};

async function refreshData() {
  const data = await apiGet('bootstrap');
  if (!data.ok) return showAlert(data.message || 'Gagal memuat data', 'error');
  state = { ...state, ...data };
  renderAll();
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

function bindForm(formId, action, transform = (d) => d) {
  document.getElementById(formId).addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = Object.fromEntries(new FormData(e.target).entries());
    const payload = transform(raw, e.target);
    const res = await apiPost(action, payload);
    if (!res.ok) return showAlert(res.message, 'error');
    showAlert(res.message);
    e.target.reset();
    await refreshData();
  });
}

document.getElementById('form-invoice').addEventListener('submit', async (e) => {
  e.preventDefault();
  const items = collectRows('invoice-items');
  const res = await apiPost('create_invoice', { items });
  if (!res.ok) return showAlert(res.message, 'error');
  showAlert(res.message);
  document.getElementById('invoice-items').innerHTML = '';
  addItemRow('invoice-items');
  await refreshData();
});

document.getElementById('form-po').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const items = collectRows('po-items');
  const res = await apiPost('create_po', { ...raw, items });
  if (!res.ok) return showAlert(res.message, 'error');
  showAlert(res.message);
  document.getElementById('po-items').innerHTML = '';
  addItemRow('po-items');
  await refreshData();
});

bindForm('form-payment', 'add_payment');
bindForm('form-bahan', 'add_bahan');
bindForm('form-supply', 'add_supply');
bindForm('form-opname', 'add_opname');
bindForm('form-menu', 'add_menu');
bindForm('form-customer', 'add_customer');
bindForm('form-supplier', 'add_supplier');

// Inisialisasi awal
(async () => {
  await refreshData();
  addItemRow('invoice-items');
  addItemRow('po-items');
})();