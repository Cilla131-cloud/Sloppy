// =====================================================
// Sloppy - frontend (XAMPP: Apache + PHP + MySQL)
// Semua data lewat api.php, jadi buka lewat http://localhost/Sloppy/
// (jangan dibuka langsung dari file:// atau Live Server)
// =====================================================
const API_URL = 'api.php';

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

// ---------- helper umum ----------
const $ = (id) => document.getElementById(id);

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const rp = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

function showAlert(msg, type = 'success') {
  const el = $('alert');
  if (!el) return;
  el.textContent = msg;
  el.className = `alert ${type}`;
  clearTimeout(showAlert._timer);
  showAlert._timer = setTimeout(() => (el.className = 'alert hidden'), 4000);
}

// isi innerHTML; kalau elemennya <select>, pilihan user dipertahankan
function setHtml(id, html) {
  const el = $(id);
  if (!el) return;
  const prev = el.tagName === 'SELECT' ? el.value : null;
  el.innerHTML = html;
  if (prev) el.value = prev;
}

async function api(action, { method = 'GET', params = {}, body = null } = {}) {
  const qs = new URLSearchParams({ action, ...params });
  let res;
  try {
    res = await fetch(`${API_URL}?${qs}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (_) {
    throw new Error('Tidak bisa terhubung ke server. Pastikan Apache & MySQL di XAMPP menyala.');
  }
  let data;
  try {
    data = await res.json();
  } catch (_) {
    throw new Error('Respon server bukan JSON. Buka lewat http://localhost/Sloppy/ (bukan file://) dan cek api.php.');
  }
  if (!res.ok || !data.ok) throw new Error(data.message || `HTTP ${res.status}`);
  return data;
}
const apiGet = (action, params) => api(action, { params });
const apiPost = (action, body) => api(action, { method: 'POST', body });

// jalankan aksi + tampilkan pesan sukses/gagal + muat ulang data
async function run(fn, { refresh = true } = {}) {
  try {
    const msg = await fn();
    if (msg) showAlert(msg);
    if (refresh) await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

const formData = (form) => Object.fromEntries(new FormData(form).entries());

function parseNonNegNumber(rawVal, label) {
  const n = Number(String(rawVal ?? '').replace(',', '.'));
  if (String(rawVal ?? '').trim() === '' || Number.isNaN(n) || n < 0) {
    throw new Error(`${label} harus berupa angka 0 atau lebih`);
  }
  return n;
}

// ---------- logo sloppy & perapian posisi header/nav ----------
const LOGO_CANDIDATES_MAIN = [
  'Logo Sloppy New.png',
  'Logo%20Sloppy%20New.png',
  'logo-sloppy-new.png',
  'assets/Logo Sloppy New.png',
  'img/Logo Sloppy New.png',
];

const LOGO_CANDIDATES_BLUE = [
  'Logo Sloppy New Blue.png',
  'Logo%20Sloppy%20New%20Blue.png',
  'logo-sloppy-new-blue.png',
  'assets/Logo Sloppy New Blue.png',
  'img/Logo Sloppy New Blue.png',
];

function attachSmartLogoFallback(imgEl, candidates) {
  let idx = 0;
  imgEl.addEventListener('error', () => {
    idx += 1;
    if (idx < candidates.length) {
      imgEl.src = candidates[idx];
    } else {
      imgEl.style.display = 'none';
    }
  });
}

function findPosAndStokHeading() {
  const headings = [...document.querySelectorAll('h1, h2, h3, .page-title, .brand-title, header h1, header h2, header div, header span')];
  for (const el of headings) {
    if (el.closest('#sloppy-logo-brand')) continue;
    if (el.children.length > 2) continue;
    const txt = (el.textContent || '').trim().toLowerCase();
    if (txt === 'pos & stok' || txt.includes('pos & stok')) {
      return el;
    }
  }
  return null;
}

function wrapNavInsideContainer() {
  const nav = document.querySelector('nav, .nav-tabs, .tabs');
  if (!nav) return;
  nav.classList.add('sloppy-nav-aligned');
  if (nav.parentElement === document.body) {
    const wrap = document.createElement('div');
    wrap.className = 'sloppy-nav-shell';
    nav.parentNode.insertBefore(wrap, nav);
    wrap.appendChild(nav);
  }
}

function mountSloppyBrandBanner() {
  wrapNavInsideContainer();
  if ($('sloppy-logo-brand')) return;

  const brandBox = document.createElement('div');
  brandBox.id = 'sloppy-logo-brand';
  brandBox.className = 'sloppy-pos-logo-wrap';
  brandBox.innerHTML = `
    <img id="sloppy-logo-main" src="${LOGO_CANDIDATES_MAIN[0]}" alt="Sloppy Homemade Ice Cream" class="sloppy-pos-logo" />
    <img id="sloppy-logo-blue" src="${LOGO_CANDIDATES_BLUE[0]}" alt="Sloppy Blue" class="sloppy-pos-logo-badge" />
  `;

  const target = findPosAndStokHeading();
  if (target) {
    target.replaceWith(brandBox);
  } else {
    const nav = document.querySelector('nav, .nav-tabs, .tabs');
    if (nav) {
      nav.insertAdjacentElement('beforebegin', brandBox);
    } else {
      document.body.prepend(brandBox);
    }
  }

  const mainImg = $('sloppy-logo-main');
  const blueImg = $('sloppy-logo-blue');
  if (mainImg) attachSmartLogoFallback(mainImg, LOGO_CANDIDATES_MAIN);
  if (blueImg) attachSmartLogoFallback(blueImg, LOGO_CANDIDATES_BLUE);
}


// ---------- navigasi tab ----------
document.querySelectorAll('.nav-btn').forEach((btn) =>
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${tab}`));
    if (tab === 'dashboard') loadDashboard();
  })
);

// ---------- safety stock ----------
// peringatan muncul saat stok <= safety + 1
function lowStatus(item) {
  const stok = Number(item.quantity ?? 0);
  const safety = Number(item.safety_stock ?? 0);
  if (safety <= 0 || stok > safety + 1) return null;
  return stok < safety ? 'kurang dari safety' : stok === safety ? 'di batas safety' : 'mendekati safety';
}

function renderSafetyAlert() {
  const box = $('safety-alert-box');
  if (!box) return;
  const warnings = [];
  for (const item of [...state.semiBahan, ...state.bahan]) {
    const status = lowStatus(item);
    if (status) {
      warnings.push(`${esc(item.nama_bahan)} (tinggal ${esc(item.quantity)} ${esc(item.satuan)}, safety ${esc(item.safety_stock)} - ${status})`);
    }
  }
  if (!warnings.length) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="safety-title">Peringatan, bahan mau habis!</div>
    <ul class="safety-list">${warnings.map((w) => `<li>- ${w}</li>`).join('')}</ul>`;
}

// ---------- baris item (invoice / PO) ----------
function menuOptionsHtml(selectedId = null) {
  return state.menu
    .map((m) => {
      const sel = selectedId !== null && Number(m.menu_id) === Number(selectedId) ? 'selected' : '';
      return `<option value="${m.menu_id}" ${sel}>${esc(m.nama_menu)} (${rp(m.harga)})</option>`;
    })
    .join('');
}

function itemRowHtml(menuId = null, qty = 1) {
  return `
    <div class="item-row">
      <select class="item-menu" required>${menuOptionsHtml(menuId)}</select>
      <input type="number" class="item-qty" min="1" value="${esc(qty)}" required />
      <button type="button" class="btn-danger" data-act="row-remove">x</button>
    </div>`;
}

function addItemRow(containerId, menuId = null, qty = 1) {
  const el = $(containerId);
  if (!el) return;
  el.insertAdjacentHTML('beforeend', itemRowHtml(menuId, qty));
}

function collectRows(root) {
  return [...root.querySelectorAll('.item-row')]
    .map((r) => ({
      menu_id: Number(r.querySelector('.item-menu').value),
      quantity: Number(r.querySelector('.item-qty').value),
    }))
    .filter((r) => r.menu_id > 0 && r.quantity > 0);
}

// supaya dropdown menu di baris yang sudah ada ikut update saat menu baru ditambah
function refreshRowSelects() {
  document.querySelectorAll('.item-row .item-menu').forEach((sel) => {
    const prev = sel.value;
    sel.innerHTML = menuOptionsHtml(prev || null);
  });
}

// ---------- render ----------
function renderAll() {
  renderSafetyAlert();
  refreshRowSelects();

  const unpaid = state.invoices.filter((i) => !Number(i.sudah_bayar));
  setHtml(
    'pay-invoice-select',
    unpaid.length
      ? unpaid.map((i) => `<option value="${i.invoice_id}">Invoice #${i.invoice_id} - ${rp(i.harga_total)}</option>`).join('')
      : '<option value="">-- Tidak ada invoice yang belum dibayar --</option>'
  );

  setHtml(
    'po-customer-select',
    state.customers.map((c) => `<option value="${esc(c.no_telepon)}">${esc(c.nama_customer)} (${esc(c.no_telepon)})</option>`).join('')
  );

  const bahanOpts = state.bahan.map((b) => `<option value="${b.bahan_id}">${esc(b.nama_bahan)} (${esc(b.quantity)} ${esc(b.satuan)})</option>`).join('');
  setHtml('supply-bahan-select', bahanOpts);
  setHtml('opname-bahan-select', bahanOpts);
  setHtml('menu-bahan-select', `<option value="">-- Tanpa bahan baku --</option>${bahanOpts}`);
  setHtml('semi-bahan-baku-select', `<option value="">-- Tidak potong bahan baku --</option>${bahanOpts}`);

  const semiOpts = state.semiBahan.map((s) => `<option value="${s.id}">${esc(s.nama_bahan)} (${esc(s.quantity)} ${esc(s.satuan)})</option>`).join('');
  setHtml('semi-existing-select', `<option value="">-- Buat Bahan Setengah Jadi Baru --</option>${semiOpts}`);
  setHtml('menu-semi-select', `<option value="">-- Tanpa bahan setengah jadi --</option>${semiOpts}`);

  setHtml('supply-supplier-select', state.suppliers.map((s) => `<option value="${s.supplier_id}">${esc(s.nama_supplier)}</option>`).join(''));

  setHtml(
    'tbl-invoices',
    state.invoices
      .map(
        (i) => `
      <tr>
        <td>#${i.invoice_id}</td>
        <td>${esc(i.tanggal_invoice)}</td>
        <td>${esc(i.quantity)}</td>
        <td>${rp(i.harga_total)}</td>
        <td>${Number(i.sudah_bayar) ? 'Lunas' : 'Belum bayar'}</td>
        <td>
          <button type="button" class="btn-secondary" data-act="invoice-detail" data-id="${i.invoice_id}">Detail</button>
          <button type="button" class="btn-primary" data-act="invoice-edit" data-id="${i.invoice_id}">Edit</button>
          <button type="button" class="btn-danger" data-act="invoice-delete" data-id="${i.invoice_id}">Hapus</button>
        </td>
      </tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-payments',
    state.payments
      .map((p) => `<tr><td>#${p.payment_id}</td><td>#${p.invoice_id}</td><td>${esc(p.metode)}</td><td>${rp(p.total)}</td><td>${esc(p.tanggal)}</td></tr>`)
      .join('')
  );

  setHtml(
    'tbl-pos',
    state.pos
      .map(
        (p) => `
      <tr>
        <td>#${p.po_id}</td>
        <td>${esc(p.nama_customer)}</td>
        <td>${esc(p.tanggal_order)}</td>
        <td>${esc(p.tanggal_pengambilan)}</td>
        <td>${esc(p.quantity)}</td>
        <td>
          <button type="button" class="btn-secondary" data-act="po-detail" data-id="${p.po_id}">Detail</button>
          <button type="button" class="btn-primary" data-act="po-edit" data-id="${p.po_id}">Edit</button>
          <button type="button" class="btn-danger" data-act="po-delete" data-id="${p.po_id}">Hapus</button>
        </td>
      </tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-bahan',
    state.bahan
      .map(
        (b) => `
      <tr class="${lowStatus(b) ? 'row-danger' : ''}">
        <td>${b.bahan_id}</td>
        <td>${esc(b.nama_bahan)}</td>
        <td>${esc(b.satuan)}</td>
        <td>${esc(b.quantity)}</td>
        <td>${esc(b.safety_stock)}</td>
        <td>
          <button type="button" class="btn-secondary" data-act="bahan-edit" data-id="${b.bahan_id}">Edit</button>
          <button type="button" class="btn-danger" data-act="bahan-delete" data-id="${b.bahan_id}">Hapus</button>
        </td>
      </tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-opname',
    state.opname
      .map((o) => `<tr><td>#${o.opname_id}</td><td>${esc(o.nama_bahan)}</td><td>${esc(o.stok_awal)}</td><td>${esc(o.stok_akhir)}</td><td>${esc(o.quantity)}</td></tr>`)
      .join('')
  );

  setHtml(
    'tbl-semi-bahan',
    state.semiBahan
      .map(
        (s) => `
      <tr class="${lowStatus(s) ? 'row-danger' : ''}">
        <td>${s.id}</td>
        <td>${esc(s.nama_bahan)}</td>
        <td>${esc(s.satuan)}</td>
        <td>${esc(s.quantity)}</td>
        <td>${esc(s.safety_stock)}</td>
        <td>
          <button type="button" class="btn-secondary" data-act="semi-edit" data-id="${s.id}">Edit</button>
          <button type="button" class="btn-danger" data-act="semi-delete" data-id="${s.id}">Hapus</button>
        </td>
      </tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-menu',
    state.menu
      .map(
        (m) => `
      <tr>
        <td>${m.menu_id}</td>
        <td>${esc(m.nama_menu)}</td>
        <td>${rp(m.harga)}</td>
        <td>
          <button type="button" class="btn-secondary" data-act="menu-edit" data-id="${m.menu_id}">Edit</button>
          <button type="button" class="btn-danger" data-act="menu-delete" data-id="${m.menu_id}">Hapus</button>
        </td>
      </tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-customer',
    state.customers
      .map(
        (c) => `
      <tr>
        <td>${esc(c.no_telepon)}</td>
        <td>${esc(c.nama_customer)}</td>
        <td>${esc(c.alamat ?? '-')}</td>
        <td>
          <button type="button" class="btn-secondary" data-act="customer-edit" data-id="${esc(c.no_telepon)}">Edit</button>
          <button type="button" class="btn-danger" data-act="customer-delete" data-id="${esc(c.no_telepon)}">Hapus</button>
        </td>
      </tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-supplier',
    state.suppliers
      .map(
        (s) => `
      <tr>
        <td>${s.supplier_id}</td>
        <td>${esc(s.nama_supplier)}</td>
        <td>${esc(s.no_telepon)}</td>
        <td>
          <button type="button" class="btn-secondary" data-act="supplier-edit" data-id="${s.supplier_id}">Edit</button>
          <button type="button" class="btn-danger" data-act="supplier-delete" data-id="${s.supplier_id}">Hapus</button>
        </td>
      </tr>`
      )
      .join('')
  );
}

async function refreshData() {
  try {
    const d = await apiGet('bootstrap');
    state = {
      customers: d.customers,
      suppliers: d.suppliers,
      bahan: d.bahan,
      semiBahan: d.semi,
      menu: d.menu,
      invoices: d.invoices,
      payments: d.payments,
      opname: d.opname,
      pos: d.pos,
    };
    
    renderAll();
    if ($('tab-dashboard')?.classList.contains('active')) loadDashboard();
  } catch (err) {
    showAlert(`Gagal memuat data: ${err.message}`, 'error');
  }
}

// ---------- detail & editor item (invoice / PO) ----------
const EDITORS = {
  invoice: { box: 'invoice-edit-box', detailBox: 'invoice-detail-box', detail: 'invoice_detail', idParam: 'invoice_id', save: 'update_invoice', label: 'Invoice' },
  po: { box: 'po-edit-box', detailBox: 'po-detail-box', detail: 'po_detail', idParam: 'po_id', save: 'update_po', label: 'PO' },
};

async function viewDetail(kind, id) {
  const cfg = EDITORS[kind];
  const { items } = await apiGet(cfg.detail, { [cfg.idParam]: id });
  $(cfg.box)?.classList.add('hidden');
  const total = items.reduce((s, it) => s + Number(it.subtotal), 0);
  const box = $(cfg.detailBox);
  if (!box) return;
  box.classList.remove('hidden');
  box.innerHTML = `<strong>Detail ${cfg.label} #${esc(id)}</strong><ul>${
    items.map((it) => `<li>${esc(it.nama_menu)} x ${esc(it.quantity)} = ${rp(it.subtotal)}</li>`).join('') || '<li>Kosong</li>'
  }</ul><strong>Total: ${rp(total)}</strong>`;
}

async function openEditor(kind, id) {
  const cfg = EDITORS[kind];
  const { items } = await apiGet(cfg.detail, { [cfg.idParam]: id });
  $(cfg.detailBox)?.classList.add('hidden');
  const box = $(cfg.box);
  if (!box) return;
  box.classList.remove('hidden');
  box.dataset.kind = kind;
  box.dataset.id = String(id);
  box.innerHTML = `
    <strong>Edit ${cfg.label} #${esc(id)} (ubah menu & qty)</strong>
    <div class="edit-rows mt">${
      items.length ? items.map((it) => itemRowHtml(it.menu_id, it.quantity)).join('') : itemRowHtml()
    }</div>
    <div class="row-actions">
      <button type="button" class="btn-secondary" data-act="edit-add" data-kind="${kind}">+ Tambah Menu</button>
      <button type="button" class="btn-primary" data-act="edit-save" data-kind="${kind}">Simpan Perubahan</button>
      <button type="button" class="btn-secondary" data-act="edit-cancel" data-kind="${kind}">Batal</button>
    </div>`;
}

function closeEditor(kind) {
  const box = $(EDITORS[kind].box);
  if (!box) return;
  box.classList.add('hidden');
  box.innerHTML = '';
}

// ---------- panel form edit master data (bahan, semi, menu, customer, supplier) ----------
function ensurePanelBox(boxId, anchorId) {
  let box = $(boxId);
  if (box) return box;

  const anchor = $(anchorId);
  if (!anchor) return null;

  box = document.createElement('div');
  box.id = boxId;
  box.className = 'edit-box hidden mt';

  const container = anchor.closest('table') || anchor;
  container.insertAdjacentElement('afterend', box);
  return box;
}

function closePanelBox(boxId) {
  const box = $(boxId);
  if (!box) return;
  box.classList.add('hidden');
  box.innerHTML = '';
}

function openPanelBox(boxId, idAttr, idVal, title, fieldsHtml, saveAct, cancelAct, anchorId = null) {
  const box = ensurePanelBox(boxId, anchorId);
  if (!box) return;
  box.classList.remove('hidden');
  box.dataset[idAttr] = String(idVal);
  box.innerHTML = `
    <strong>${title}</strong>
    <div class="edit-rows mt">${fieldsHtml}</div>
    <div class="row-actions">
      <button type="button" class="btn-primary" data-act="${saveAct}">Simpan Perubahan</button>
      <button type="button" class="btn-secondary" data-act="${cancelAct}">Batal</button>
    </div>`;
}

function openBahanEditor(id) {
  const b = state.bahan.find((x) => String(x.bahan_id) === String(id));
  if (!b) return;
  openPanelBox(
    'bahan-edit-box',
    'id',
    b.bahan_id,
    `Edit Bahan Baku #${esc(b.bahan_id)}`,
    `
      <input type="text" id="edit-bahan-nama" value="${esc(b.nama_bahan)}" placeholder="Nama bahan" required />
      <input type="text" id="edit-bahan-satuan" value="${esc(b.satuan)}" placeholder="Satuan" required />
      <input type="number" step="any" min="0" id="edit-bahan-qty" value="${esc(b.quantity)}" placeholder="Stok" required />
      <input type="number" step="any" min="0" id="edit-bahan-safety" value="${esc(b.safety_stock ?? 2)}" placeholder="Safety stock" required />
    `,
    'bahan-save',
    'bahan-cancel',
    'tbl-bahan'
  );
}

function openSemiEditor(id) {
  const s = state.semiBahan.find((x) => String(x.id) === String(id));
  if (!s) return;
  openPanelBox(
    'semi-edit-box',
    'id',
    s.id,
    `Edit Bahan Setengah Jadi #${esc(s.id)}`,
    `
      <input type="text" id="edit-semi-nama" value="${esc(s.nama_bahan)}" placeholder="Nama bahan setengah jadi" required />
      <input type="text" id="edit-semi-satuan" value="${esc(s.satuan)}" placeholder="Satuan" required />
      <input type="number" step="any" min="0" id="edit-semi-qty" value="${esc(s.quantity)}" placeholder="Stok" required />
      <input type="number" step="any" min="0" id="edit-semi-safety" value="${esc(s.safety_stock ?? 2)}" placeholder="Safety stock" required />
    `,
    'semi-save',
    'semi-cancel',
    'tbl-semi-bahan'
  );
}

function openMenuEditor(id) {
  const m = state.menu.find((x) => String(x.menu_id) === String(id));
  if (!m) return;
  openPanelBox(
    'menu-edit-box',
    'id',
    m.menu_id,
    `Edit Menu #${esc(m.menu_id)}`,
    `
      <input type="text" id="edit-menu-nama" value="${esc(m.nama_menu)}" placeholder="Nama menu" required />
      <input type="number" step="any" min="0" id="edit-menu-harga" value="${esc(m.harga)}" placeholder="Harga (Rp)" required />
    `,
    'menu-save',
    'menu-cancel',
    'tbl-menu'
  );
}

function openCustomerEditor(phone) {
  const c = state.customers.find((x) => String(x.no_telepon) === String(phone));
  if (!c) return;
  openPanelBox(
    'customer-edit-box',
    'phone',
    c.no_telepon,
    `Edit Customer (${esc(c.no_telepon)})`,
    `
      <input type="text" id="edit-customer-nama" value="${esc(c.nama_customer)}" placeholder="Nama customer" required />
      <input type="text" id="edit-customer-alamat" value="${esc(c.alamat ?? '')}" placeholder="Alamat (opsional)" />
    `,
    'customer-save',
    'customer-cancel',
    'tbl-customer'
  );
}

function openSupplierEditor(id) {
  const s = state.suppliers.find((x) => String(x.supplier_id) === String(id));
  if (!s) return;
  openPanelBox(
    'supplier-edit-box',
    'id',
    s.supplier_id,
    `Edit Supplier #${esc(s.supplier_id)}`,
    `
      <input type="text" id="edit-supplier-nama" value="${esc(s.nama_supplier)}" placeholder="Nama supplier" required />
      <input type="text" id="edit-supplier-telp" value="${esc(s.no_telepon)}" placeholder="No. telepon" required />
      <input type="text" id="edit-supplier-alamat" value="${esc(s.alamat ?? '')}" placeholder="Alamat (opsional)" />
    `,
    'supplier-save',
    'supplier-cancel',
    'tbl-supplier'
  );
}

// ---------- aksi tombol di tabel (event delegation) ----------
const actions = {
  'row-remove': (_id, btn) => btn.closest('.item-row').remove(),

  // invoice
  'invoice-detail': (id) => viewDetail('invoice', id),
  'invoice-edit': (id) => openEditor('invoice', id),
  'invoice-delete': (id) =>
    run(async () => {
      if (!confirm(`Yakin hapus Invoice #${id}? Item & pembayaran terkait ikut terhapus, stok dikembalikan.`)) return;
      const r = await apiPost('delete_invoice', { invoice_id: Number(id) });
      $('invoice-detail-box')?.classList.add('hidden');
      closeEditor('invoice');
      return r.message;
    }),

  // PO
  'po-detail': (id) => viewDetail('po', id),
  'po-edit': (id) => openEditor('po', id),
  'po-delete': (id) =>
    run(async () => {
      if (!confirm(`Yakin hapus PO #${id}?`)) return;
      const r = await apiPost('delete_po', { po_id: Number(id) });
      $('po-detail-box')?.classList.add('hidden');
      closeEditor('po');
      return r.message;
    }),

  // editor item
  'edit-add': (_id, btn) => $(EDITORS[btn.dataset.kind].box).querySelector('.edit-rows').insertAdjacentHTML('beforeend', itemRowHtml()),
  'edit-cancel': (_id, btn) => closeEditor(btn.dataset.kind),
  'edit-save': (_id, btn) =>
    run(async () => {
      const kind = btn.dataset.kind;
      const cfg = EDITORS[kind];
      const box = $(cfg.box);
      const items = collectRows(box);
      if (!items.length) throw new Error(`${cfg.label} harus memiliki minimal 1 item menu`);
      const r = await apiPost(cfg.save, { [cfg.idParam]: Number(box.dataset.id), items });
      closeEditor(kind);
      return r.message;
    }),

  // menu
  'menu-edit': (id) => openMenuEditor(id),
  'menu-cancel': () => closePanelBox('menu-edit-box'),
  'menu-save': () =>
    run(async () => {
      const box = $('menu-edit-box');
      const menu_id = Number(box?.dataset.id || 0);
      const nama_menu = $('edit-menu-nama')?.value.trim() || '';
      const harga = parseNonNegNumber($('edit-menu-harga')?.value, 'Harga menu');
      if (!nama_menu) throw new Error('Nama menu wajib diisi');
      const r = await apiPost('update_menu', { menu_id, nama_menu, harga });
      closePanelBox('menu-edit-box');
      return r.message;
    }),
  'menu-delete': (id) =>
    run(async () => {
      const m = state.menu.find((x) => String(x.menu_id) === String(id));
      if (!confirm(`Yakin hapus menu ${m ? m.nama_menu : '#' + id}?`)) return;
      const r = await apiPost('delete_menu', { menu_id: Number(id) });
      if ($('menu-edit-box')?.dataset.id === String(id)) closePanelBox('menu-edit-box');
      return r.message;
    }),

  // customer
  'customer-edit': (phone) => openCustomerEditor(phone),
  'customer-cancel': () => closePanelBox('customer-edit-box'),
  'customer-save': () =>
    run(async () => {
      const box = $('customer-edit-box');
      const no_telepon = String(box?.dataset.phone || '').trim();
      const nama_customer = $('edit-customer-nama')?.value.trim() || '';
      const alamat = $('edit-customer-alamat')?.value ?? '';
      if (!no_telepon) throw new Error('No. telepon tidak ditemukan');
      if (!nama_customer) throw new Error('Nama customer wajib diisi');
      const r = await apiPost('update_customer', { no_telepon, nama_customer, alamat });
      closePanelBox('customer-edit-box');
      return r.message;
    }),
  'customer-delete': (phone) =>
    run(async () => {
      const c = state.customers.find((x) => String(x.no_telepon) === String(phone));
      if (!confirm(`Yakin hapus customer ${c ? `${c.nama_customer} (${c.no_telepon})` : phone}?`)) return;
      const r = await apiPost('delete_customer', { no_telepon: phone });
      if ($('customer-edit-box')?.dataset.phone === String(phone)) closePanelBox('customer-edit-box');
      return r.message;
    }),

  // supplier
  'supplier-edit': (id) => openSupplierEditor(id),
  'supplier-cancel': () => closePanelBox('supplier-edit-box'),
  'supplier-save': () =>
    run(async () => {
      const box = $('supplier-edit-box');
      const supplier_id = Number(box?.dataset.id || 0);
      const nama_supplier = $('edit-supplier-nama')?.value.trim() || '';
      const no_telepon = $('edit-supplier-telp')?.value.trim() || '';
      const alamat = $('edit-supplier-alamat')?.value ?? '';
      if (!nama_supplier) throw new Error('Nama supplier wajib diisi');
      if (!no_telepon) throw new Error('No. telepon supplier wajib diisi');
      const r = await apiPost('update_supplier', { supplier_id, nama_supplier, no_telepon, alamat });
      closePanelBox('supplier-edit-box');
      return r.message;
    }),
  'supplier-delete': (id) =>
    run(async () => {
      const s = state.suppliers.find((x) => String(x.supplier_id) === String(id));
      if (!confirm(`Yakin hapus supplier ${s ? s.nama_supplier : '#' + id}? Riwayat supply-nya ikut terhapus.`)) return;
      const r = await apiPost('delete_supplier', { supplier_id: Number(id) });
      if ($('supplier-edit-box')?.dataset.id === String(id)) closePanelBox('supplier-edit-box');
      return r.message;
    }),

  // bahan baku
  'bahan-edit': (id) => openBahanEditor(id),
  'bahan-cancel': () => closePanelBox('bahan-edit-box'),
  'bahan-save': () =>
    run(async () => {
      const box = $('bahan-edit-box');
      const bahan_id = Number(box?.dataset.id || 0);
      const nama_bahan = $('edit-bahan-nama')?.value.trim() || '';
      const satuan = $('edit-bahan-satuan')?.value.trim() || '';
      const quantity = parseNonNegNumber($('edit-bahan-qty')?.value, 'Stok');
      const safety_stock = parseNonNegNumber($('edit-bahan-safety')?.value, 'Safety stock');
      if (!nama_bahan) throw new Error('Nama bahan wajib diisi');
      if (!satuan) throw new Error('Satuan wajib diisi');
      const r = await apiPost('update_bahan', { bahan_id, nama_bahan, satuan, quantity, safety_stock });
      closePanelBox('bahan-edit-box');
      return r.message;
    }),
  'bahan-delete': (id) =>
    run(async () => {
      if (!confirm('Hapus bahan baku ini? Riwayat supply & opname-nya ikut terhapus.')) return;
      const r = await apiPost('delete_bahan', { bahan_id: Number(id) });
      if ($('bahan-edit-box')?.dataset.id === String(id)) closePanelBox('bahan-edit-box');
      return r.message;
    }),

  // bahan setengah jadi
  'semi-edit': (id) => openSemiEditor(id),
  'semi-cancel': () => closePanelBox('semi-edit-box'),
  'semi-save': () =>
    run(async () => {
      const box = $('semi-edit-box');
      const id = Number(box?.dataset.id || 0);
      const nama_bahan = $('edit-semi-nama')?.value.trim() || '';
      const satuan = $('edit-semi-satuan')?.value.trim() || '';
      const quantity = parseNonNegNumber($('edit-semi-qty')?.value, 'Stok');
      const safety_stock = parseNonNegNumber($('edit-semi-safety')?.value, 'Safety stock');
      if (!nama_bahan) throw new Error('Nama bahan setengah jadi wajib diisi');
      if (!satuan) throw new Error('Satuan wajib diisi');
      const r = await apiPost('update_semi', { id, nama_bahan, satuan, quantity, safety_stock });
      closePanelBox('semi-edit-box');
      return r.message;
    }),
  'semi-delete': (id) =>
    run(async () => {
      if (!confirm('Hapus bahan setengah jadi ini?')) return;
      const r = await apiPost('delete_semi', { id: Number(id) });
      if ($('semi-edit-box')?.dataset.id === String(id)) closePanelBox('semi-edit-box');
      return r.message;
    }),
};

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const fn = actions[btn.dataset.act];
  if (!fn) return;
  try {
    await fn(btn.dataset.id, btn);
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// ---------- form submit ----------
function onSubmit(formId, handler) {
  const form = $(formId);
  if (!form) return;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const currentForm = e.currentTarget;
    run(async () => {
      const msg = await handler(formData(currentForm), currentForm);
      return msg;
    });
  });
}

function setDefaultDates() {
  const today = new Date();
  const iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const form = $('form-po');
  if (!form) return;
  if (!form.tanggal_order.value) form.tanggal_order.value = iso;
  if (!form.tanggal_pengambilan.value) form.tanggal_pengambilan.value = iso;
}

$('btn-add-inv-row')?.addEventListener('click', () => addItemRow('invoice-items'));
$('btn-add-po-row')?.addEventListener('click', () => addItemRow('po-items'));

onSubmit('form-invoice', async () => {
  const items = collectRows($('invoice-items'));
  if (!items.length) throw new Error('Pilih minimal 1 menu');
  const r = await apiPost('create_invoice', { items });
  $('invoice-items').innerHTML = '';
  addItemRow('invoice-items');
  return r.message;
});

onSubmit('form-payment', async (raw, form) => {
  if (!raw.invoice_id) throw new Error('Pilih invoice yang akan dibayar');
  const r = await apiPost('add_payment', {
    invoice_id: Number(raw.invoice_id),
    metode: raw.metode,
    total: raw.total,
  });
  form.reset();
  return r.message;
});

onSubmit('form-po', async (raw, form) => {
  const items = collectRows($('po-items'));
  if (!items.length) throw new Error('Pilih minimal 1 menu untuk PO');
  if (raw.tanggal_pengambilan < raw.tanggal_order) throw new Error('Tanggal pengambilan tidak boleh sebelum tanggal order');
  const r = await apiPost('create_po', { ...raw, items });
  $('po-items').innerHTML = '';
  addItemRow('po-items');
  form.reset();
  setDefaultDates();
  return r.message;
});

onSubmit('form-bahan', async (raw, form) => {
  const r = await apiPost('add_bahan', raw);
  form.reset();
  return r.message;
});

onSubmit('form-supply', async (raw, form) => {
  const r = await apiPost('add_supply', { supplier_id: Number(raw.supplier_id), bahan_id: Number(raw.bahan_id), quantity: raw.quantity });
  form.reset();
  return r.message;
});

onSubmit('form-opname', async (raw, form) => {
  const r = await apiPost('add_opname', { bahan_id: Number(raw.bahan_id), stok_akhir: raw.stok_akhir });
  form.reset();
  return r.message;
});

onSubmit('form-produksi-semi', async (raw, form) => {
  const qtyPakai = Number(raw.qty_bahan_pakai || 0);
  const bahanId = Number(raw.bahan_id || 0);
  if (bahanId > 0 && qtyPakai > 0) {
    const b = state.bahan.find((x) => Number(x.bahan_id) === bahanId);
    if (b && Number(b.quantity) < qtyPakai) throw new Error(`Stok ${b.nama_bahan} cuma ${b.quantity} ${b.satuan}`);
  }
  const r = await apiPost('produce_semi', { ...raw, semi_id: $('semi-existing-select')?.value || null });
  form.reset();
  return r.message;
});

// pilih bahan setengah jadi yang ada -> isi otomatis nama, satuan, safety
$('semi-existing-select')?.addEventListener('change', (e) => {
  const found = state.semiBahan.find((s) => String(s.id) === String(e.target.value));
  if (!found) return;
  if ($('semi-nama-input')) $('semi-nama-input').value = found.nama_bahan;
  if ($('semi-satuan-input')) $('semi-satuan-input').value = found.satuan;
  if ($('semi-safety-input')) $('semi-safety-input').value = Number(found.safety_stock ?? 2);
});

onSubmit('form-menu', async (raw, form) => {
  const r = await apiPost('add_menu', raw);
  form.reset();
  return r.message;
});

onSubmit('form-customer', async (raw, form) => {
  const r = await apiPost('add_customer', raw);
  form.reset();
  return r.message;
});

onSubmit('form-supplier', async (raw, form) => {
  const r = await apiPost('add_supplier', raw);
  form.reset();
  return r.message;
});

// ---------- dashboard (rekap harian & bulanan) ----------
const pad2 = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const isoMonth = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
const fmtNum = (n) => Number(n || 0).toLocaleString('id-ID');

const dash = { view: 'harian', date: isoDate(new Date()), month: isoMonth(new Date()), req: 0 };

function shiftDate(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

function shiftMonth(iso, n) {
  const [y, m] = iso.split('-').map(Number);
  return isoMonth(new Date(y, m - 1 + n, 1));
}

function labelDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function labelMonth(iso) {
  const [y, m] = iso.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

// catatan kecil di kartu: naik/turun dibanding periode sebelumnya
function deltaNote(now, prev, label) {
  if (!prev) return `<div class="stat-note">${now ? `Belum ada data ${label}` : '&nbsp;'}</div>`;
  const pct = Math.round(((now - prev) / prev) * 100);
  if (pct === 0) return `<div class="stat-note">Sama dengan ${label}</div>`;
  return `<div class="stat-note ${pct > 0 ? 'up' : 'down'}">${pct > 0 ? 'Naik' : 'Turun'} ${Math.abs(pct)}% dari ${label}</div>`;
}

const statCard = (label, value, notes = '') =>
  `<div class="card"><div class="stat-label">${label}</div><div class="stat-value">${value}</div>${notes}</div>`;

function statsHtml(d, prev, prevLabel) {
  const jumlah = Number(d.invoice.jumlah);
  const omzet = Number(d.invoice.omzet);
  const belum = d.belum_bayar;
  const nBayar = d.pembayaran.reduce((s, p) => s + Number(p.jumlah), 0);

  let invoiceNotes = '<div class="stat-note">Belum ada invoice</div>';
  if (jumlah) {
    invoiceNotes = `<div class="stat-note">Rata-rata ${rp(Math.round(omzet / jumlah))} per invoice</div>`;
    invoiceNotes += Number(belum.jumlah)
      ? `<div class="stat-note warn">${fmtNum(belum.jumlah)} belum dibayar (${rp(belum.total)})</div>`
      : '<div class="stat-note">Semua sudah dibayar</div>';
  }

  return `
    <div class="stat-grid">
      ${statCard('Penjualan', rp(omzet), deltaNote(omzet, Number(prev.invoice.omzet), prevLabel))}
      ${statCard('Uang masuk', rp(d.uang_masuk), `<div class="stat-note">${fmtNum(nBayar)} pembayaran</div>`)}
      ${statCard('Invoice', fmtNum(jumlah), invoiceNotes)}
      ${statCard('Item terjual', fmtNum(d.invoice.item))}
    </div>`;
}

function metodeCard(d) {
  const body = d.pembayaran.length
    ? `<div class="table-wrap"><table>
        <thead><tr><th>Metode</th><th class="num">Transaksi</th><th class="num">Total</th></tr></thead>
        <tbody>${d.pembayaran
          .map((p) => `<tr><td>${esc(p.metode)}</td><td class="num">${fmtNum(p.jumlah)}</td><td class="num">${rp(p.total)}</td></tr>`)
          .join('')}</tbody>
      </table></div>`
    : '<p class="empty-note">Belum ada pembayaran di periode ini.</p>';
  return `<div class="card"><h3>Pembayaran per metode</h3>${body}</div>`;
}

function menuCard(d) {
  const body = d.menu.length
    ? `<div class="table-wrap"><table>
        <thead><tr><th>Menu</th><th class="num">Terjual</th><th class="num">Penjualan</th></tr></thead>
        <tbody>${d.menu
          .map((m) => `<tr><td>${esc(m.nama_menu)}</td><td class="num">${fmtNum(m.qty)}</td><td class="num">${rp(m.omzet)}</td></tr>`)
          .join('')}</tbody>
      </table></div>`
    : '<p class="empty-note">Belum ada menu terjual di periode ini.</p>';
  return `<div class="card"><h3>Menu terlaris</h3>${body}</div>`;
}

function activityCard(d) {
  return `
    <div class="card">
      <h3>Aktivitas lain</h3>
      <ul class="kv-list">
        <li><span>Pre-order masuk</span><strong>${fmtNum(d.po_masuk.jumlah)} PO (${fmtNum(d.po_masuk.item)} item)</strong></li>
        <li><span>Pre-order diambil</span><strong>${fmtNum(d.po_ambil.jumlah)} PO (${fmtNum(d.po_ambil.item)} item)</strong></li>
        <li><span>Supply bahan baku</span><strong>${fmtNum(d.supply.jumlah)} kali</strong></li>
        <li><span>Produksi setengah jadi</span><strong>${fmtNum(d.produksi.jumlah)} kali (${fmtNum(d.produksi.dibuat)} dibuat)</strong></li>
      </ul>
    </div>`;
}

function invoiceTodayCard(d) {
  const body = d.daftar_invoice.length
    ? `<div class="table-wrap"><table>
        <thead><tr><th>ID</th><th>Jam</th><th class="num">Qty</th><th class="num">Total</th><th>Status</th></tr></thead>
        <tbody>${d.daftar_invoice
          .map(
            (i) => `<tr>
              <td>#${esc(i.invoice_id)}</td>
              <td>${esc(String(i.tanggal_invoice).slice(11, 16))}</td>
              <td class="num">${fmtNum(i.quantity)}</td>
              <td class="num">${rp(i.harga_total)}</td>
              <td>${Number(i.sudah_bayar) ? 'Lunas' : 'Belum bayar'}</td>
            </tr>`
          )
          .join('')}</tbody>
      </table></div>`
    : '<p class="empty-note">Belum ada invoice di tanggal ini.</p>';
  return `<div class="card"><h3>Invoice hari ini</h3>${body}</div>`;
}

function chartCard(month, perHari) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const mon = new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'short' });

  const byDay = {};
  perHari.forEach((r) => {
    byDay[Number(String(r.tgl).slice(8, 10))] = r;
  });
  const omzets = Array.from({ length: days }, (_, i) => Number(byDay[i + 1]?.omzet || 0));
  const max = Math.max(...omzets);
  const best = max > 0 ? omzets.indexOf(max) : -1;
  const aktif = omzets.filter((v) => v > 0);
  const rata = aktif.length ? aktif.reduce((a, b) => a + b, 0) / aktif.length : 0;

  const head = best >= 0
    ? `<span>Hari terbaik: <strong>${best + 1} ${esc(mon)} (${rp(max)})</strong></span>
       <span>Rata-rata ${rp(Math.round(rata))} per hari berjualan (${aktif.length} hari)</span>`
    : '<span>Belum ada penjualan di bulan ini.</span>';

  const bars = omzets
    .map((v, i) => {
      const jml = Number(byDay[i + 1]?.jumlah || 0);
      const cls = v === 0 ? 'zero' : i === best ? 'best' : '';
      const tinggi = v > 0 ? Math.max(4, (v / max) * 100) : 0;
      return `<div class="bar-col" title="${esc(`${i + 1} ${mon}: ${rp(v)} (${jml} invoice)`)}"><div class="bar ${cls}" style="height:${tinggi}%"></div></div>`;
    })
    .join('');
  const labels = omzets.map((_, i) => `<span>${i + 1}</span>`).join('');

  return `
    <div class="card mt">
      <h3>Penjualan per hari</h3>
      <div class="chart-head">${head}</div>
      <div class="chart-scroll">
        <div style="min-width:${days * 24}px">
          <div class="bar-chart">${bars}</div>
          <div class="bar-days">${labels}</div>
        </div>
      </div>
    </div>`;
}

function renderDashboard(d) {
  $('dash-date').value = dash.date;
  $('dash-month').value = dash.month;
  $('dash-date-label').textContent = labelDate(dash.date);
  $('dash-month-label').textContent = labelMonth(dash.month);

  $('dash-harian-body').innerHTML = `
    ${statsHtml(d.harian, d.kemarin, 'kemarin')}
    <div class="grid-2">${metodeCard(d.harian)}${menuCard(d.harian)}</div>
    <div class="grid-2 mt">${invoiceTodayCard(d.harian)}${activityCard(d.harian)}</div>`;

  $('dash-bulanan-body').innerHTML = `
    ${statsHtml(d.bulanan, d.bulan_lalu, 'bulan lalu')}
    <div class="grid-2">${metodeCard(d.bulanan)}${menuCard(d.bulanan)}</div>
    ${chartCard(dash.month, d.bulanan.per_hari)}
    <div class="grid-2 mt">${activityCard(d.bulanan)}</div>`;
}

function showDashboardView() {
  document.querySelectorAll('[data-dash-view]').forEach((b) => b.classList.toggle('active', b.dataset.dashView === dash.view));
  $('dash-harian')?.classList.toggle('hidden', dash.view !== 'harian');
  $('dash-bulanan')?.classList.toggle('hidden', dash.view !== 'bulanan');
}

async function loadDashboard() {
  const token = ++dash.req; // abaikan respon lama kalau tanggal diganti cepat-cepat
  try {
    const d = await apiGet('dashboard', { date: dash.date, month: dash.month });
    if (token !== dash.req) return;
    renderDashboard(d);
  } catch (err) {
    if (token === dash.req) showAlert(`Gagal memuat dashboard: ${err.message}`, 'error');
  }
}

document.querySelectorAll('[data-dash-view]').forEach((btn) =>
  btn.addEventListener('click', () => {
    dash.view = btn.dataset.dashView;
    showDashboardView();
  })
);

function setDashDate(iso) {
  if (!iso) return;
  dash.date = iso;
  loadDashboard();
}

function setDashMonth(iso) {
  if (!iso) return;
  dash.month = iso;
  loadDashboard();
}

$('dash-date')?.addEventListener('change', (e) => setDashDate(e.target.value));
$('dash-date-prev')?.addEventListener('click', () => setDashDate(shiftDate(dash.date, -1)));
$('dash-date-next')?.addEventListener('click', () => setDashDate(shiftDate(dash.date, 1)));
$('dash-date-today')?.addEventListener('click', () => setDashDate(isoDate(new Date())));

$('dash-month')?.addEventListener('change', (e) => setDashMonth(e.target.value));
$('dash-month-prev')?.addEventListener('click', () => setDashMonth(shiftMonth(dash.month, -1)));
$('dash-month-next')?.addEventListener('click', () => setDashMonth(shiftMonth(dash.month, 1)));
$('dash-month-today')?.addEventListener('click', () => setDashMonth(isoMonth(new Date())));

showDashboardView();

// ---------- start ----------
(async () => {
  mountSloppyBrandBanner();
  setDefaultDates();
  await refreshData();
  addItemRow('invoice-items');
  addItemRow('po-items');
})();
