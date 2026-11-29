const SUPABASE_URL = 'https://tfcxnkeebdfwviaijgni.supabase.co';
const SUPABASE_KEY = 'sb_publishable_57V12X90kkjx_izwpcbLeA_w9OroR7U';
const REST_URL = `${SUPABASE_URL}/rest/v1`;

let state = {
  customers: [],
  suppliers: [],
  bahan: [],
  semiBahan: [],
  menu: [],
  menuSemiMap: {},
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

function getAlertThreshold(safety) {
  const s = Number(safety ?? 0);
  if (s <= 0) return null;
  return s + 1;
}

function renderSafetyAlert() {
  const box = document.getElementById('safety-alert-box');
  const warnings = [];

  for (const s of state.semiBahan) {
    const stok = Number(s.quantity ?? 0);
    const safety = Number(s.safety_stock ?? 0);
    const threshold = getAlertThreshold(safety);
    if (threshold !== null && stok <= threshold) {
      const status = stok < safety ? 'kurang dari safety' : stok === safety ? 'di batas safety' : 'mendekati safety';
      warnings.push(`${s.nama_bahan} (tinggal ${stok} ${s.satuan}, safety ${safety} - ${status})`);
    }
  }

  for (const b of state.bahan) {
    const stok = Number(b.quantity ?? 0);
    const safety = Number(b.safety_stock ?? 0);
    const threshold = getAlertThreshold(safety);
    if (threshold !== null && stok <= threshold) {
      const status = stok < safety ? 'kurang dari safety' : stok === safety ? 'di batas safety' : 'mendekati safety';
      warnings.push(`${b.nama_bahan} (tinggal ${stok} ${b.satuan}, safety ${safety} - ${status})`);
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

function menuOptionsHtml(selectedMenuId = null) {
  return state.menu
    .map((m) => {
      const sel = selectedMenuId !== null && Number(m.menu_id) === Number(selectedMenuId) ? 'selected' : '';
      return `<option value="${m.menu_id}" ${sel}>${m.nama_menu} (Rp ${Number(m.harga).toLocaleString('id-ID')})</option>`;
    })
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
        <td>
          <button type="button" class="btn-secondary" onclick="viewPoDetail(${p.po_id})">Detail</button>
          <button type="button" class="btn-primary" onclick="editPo(${p.po_id})">Edit</button>
          <button type="button" class="btn-danger" onclick="deletePo(${p.po_id})">Hapus</button>
        </td>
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
        const threshold = getAlertThreshold(safety);
        const low = threshold !== null && Number(b.quantity) <= threshold;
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
        const threshold = getAlertThreshold(safety);
        const low = threshold !== null && Number(s.quantity) <= threshold;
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
      .map(
        (m) => `
      <tr>
        <td>${m.menu_id}</td>
        <td>${m.nama_menu}</td>
        <td>Rp ${Number(m.harga).toLocaleString('id-ID')}</td>
        <td>
          <button type="button" class="btn-secondary" onclick="editMenu(${m.menu_id})">Edit</button>
          <button type="button" class="btn-danger" onclick="deleteMenu(${m.menu_id})">Hapus</button>
        </td>
      </tr>
    `
      )
      .join('')
  );

  setHtml(
    'tbl-customer',
    state.customers
      .map(
        (c) => `
      <tr>
        <td>${c.no_telepon}</td>
        <td>${c.nama_customer}</td>
        <td>${c.alamat ?? '-'}</td>
        <td>
          <button type="button" class="btn-secondary" onclick="editCustomer('${encodeURIComponent(c.no_telepon)}')">Edit</button>
          <button type="button" class="btn-danger" onclick="deleteCustomer('${encodeURIComponent(c.no_telepon)}')">Hapus</button>
        </td>
      </tr>
    `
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
        <td>${s.nama_supplier}</td>
        <td>${s.no_telepon}</td>
        <td>
          <button type="button" class="btn-secondary" onclick="editSupplier(${s.supplier_id})">Edit</button>
          <button type="button" class="btn-danger" onclick="deleteSupplier(${s.supplier_id})">Hapus</button>
        </td>
      </tr>
    `
      )
      .join('')
  );
}

// Edit & Hapus Menu
window.editMenu = async function (menuId) {
  const m = state.menu.find((x) => Number(x.menu_id) === Number(menuId));
  if (!m) return;

  const nama_menu = prompt('Edit Nama Menu:', m.nama_menu);
  if (nama_menu === null || !nama_menu.trim()) return;

  const hargaInput = prompt('Edit Harga Menu (Rp):', m.harga);
  if (hargaInput === null) return;
  const harga = Number(hargaInput);
  if (Number.isNaN(harga) || harga < 0) {
    return showAlert('Harga harus berupa angka 0 atau lebih', 'error');
  }

  try {
    await sbPatch(`menu?menu_id=eq.${menuId}`, { nama_menu: nama_menu.trim(), harga });
    showAlert(`Menu "${nama_menu.trim()}" berhasil diperbarui`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal edit menu: ${err.message}`, 'error');
  }
};

window.deleteMenu = async function (menuId) {
  const m = state.menu.find((x) => Number(x.menu_id) === Number(menuId));
  const label = m ? `${m.nama_menu} (#${menuId})` : `Menu #${menuId}`;
  if (!confirm(`Yakin hapus ${label}?`)) return;

  try {
    await sbDelete(`menu_bahan_setengah_jadi?menu_id=eq.${menuId}`).catch(() => {});
    await sbDelete(`menu_bahan?menu_id=eq.${menuId}`).catch(() => {});
    await sbDelete(`sub_invoice?menu_id=eq.${menuId}`).catch(() => {});
    await sbDelete(`sub_po?menu_id=eq.${menuId}`).catch(() => {});
    await sbDelete(`menu?menu_id=eq.${menuId}`);
    showAlert(`Menu ${label} berhasil dihapus`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal hapus menu: ${err.message}`, 'error');
  }
};

// Edit & Hapus Customer
window.editCustomer = async function (encodedPhone) {
  const phone = decodeURIComponent(encodedPhone);
  const c = state.customers.find((x) => String(x.no_telepon) === String(phone));
  if (!c) return;

  const nama_customer = prompt(`Edit Nama Customer (${c.no_telepon}):`, c.nama_customer);
  if (nama_customer === null || !nama_customer.trim()) return;

  const alamatInput = prompt(`Edit Alamat Customer (${c.no_telepon}):`, c.alamat ?? '');
  if (alamatInput === null) return;

  try {
    await sbPatch(`customer?no_telepon=eq.${encodeURIComponent(c.no_telepon)}`, {
      nama_customer: nama_customer.trim(),
      alamat: alamatInput.trim() || null,
    });
    showAlert(`Customer "${nama_customer.trim()}" berhasil diperbarui`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal edit customer: ${err.message}`, 'error');
  }
};

window.deleteCustomer = async function (encodedPhone) {
  const phone = decodeURIComponent(encodedPhone);
  const c = state.customers.find((x) => String(x.no_telepon) === String(phone));
  const label = c ? `${c.nama_customer} (${c.no_telepon})` : `Customer ${phone}`;
  if (!confirm(`Yakin hapus ${label}?`)) return;

  try {
    await sbDelete(`customer?no_telepon=eq.${encodeURIComponent(phone)}`);
    showAlert(`Customer ${label} berhasil dihapus`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal hapus customer: ${err.message}`, 'error');
  }
};

// Edit & Hapus Supplier
window.editSupplier = async function (supplierId) {
  const s = state.suppliers.find((x) => Number(x.supplier_id) === Number(supplierId));
  if (!s) return;

  const nama_supplier = prompt('Edit Nama Supplier:', s.nama_supplier);
  if (nama_supplier === null || !nama_supplier.trim()) return;

  const no_telepon = prompt('Edit No. Telepon Supplier:', s.no_telepon);
  if (no_telepon === null || !no_telepon.trim()) return;

  const alamatInput = prompt('Edit Alamat Supplier:', s.alamat ?? '');
  if (alamatInput === null) return;

  try {
    await sbPatch(`supplier?supplier_id=eq.${supplierId}`, {
      nama_supplier: nama_supplier.trim(),
      no_telepon: no_telepon.trim(),
      alamat: alamatInput.trim() || null,
    });
    showAlert(`Supplier "${nama_supplier.trim()}" berhasil diperbarui`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal edit supplier: ${err.message}`, 'error');
  }
};

window.deleteSupplier = async function (supplierId) {
  const s = state.suppliers.find((x) => Number(x.supplier_id) === Number(supplierId));
  const label = s ? `${s.nama_supplier} (#${supplierId})` : `Supplier #${supplierId}`;
  if (!confirm(`Yakin hapus ${label}?`)) return;

  try {
    await sbDelete(`supply?supplier_id=eq.${supplierId}`).catch(() => {});
    await sbDelete(`supplier?supplier_id=eq.${supplierId}`);
    showAlert(`Supplier ${label} berhasil dihapus`);
    await refreshData();
  } catch (err) {
    showAlert(`Gagal hapus supplier: ${err.message}`, 'error');
  }
};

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

window.editPo = async function (poId) {
  try {
    const items = await sbGet(`sub_po?po_id=eq.${poId}&order=menu_id.asc`);
    const editBox = document.getElementById('po-edit-box');
    document.getElementById('po-detail-box')?.classList.add('hidden');
    editBox.classList.remove('hidden');
    editBox.dataset.poId = String(poId);

    const rowsHtml = (items || []).length
      ? items
          .map(
            (it) => `
          <div class="item-row po-edit-row">
            <select class="item-menu po-edit-menu" required>${menuOptionsHtml(it.menu_id)}</select>
            <input type="number" class="item-qty po-edit-qty" min="1" value="${it.quantity}" required />
            <button type="button" class="btn-danger remove-row">x</button>
          </div>
        `
          )
          .join('')
      : `
          <div class="item-row po-edit-row">
            <select class="item-menu po-edit-menu" required>${menuOptionsHtml()}</select>
            <input type="number" class="item-qty po-edit-qty" min="1" value="1" required />
            <button type="button" class="btn-danger remove-row">x</button>
          </div>
        `;

    editBox.innerHTML = `
      <strong>Edit PO #${poId} (Ubah Menu & Qty)</strong>
      <div id="po-edit-rows" class="mt">${rowsHtml}</div>
      <div class="row-actions">
        <button type="button" id="btn-po-edit-add" class="btn-secondary">+ Tambah Menu</button>
        <button type="submit" class="btn-primary">Simpan Perubahan PO</button>
        <button type="button" id="btn-po-edit-cancel" class="btn-secondary">Batal</button>
      </div>
    `;

    editBox.querySelectorAll('.remove-row').forEach((btn) => {
      btn.addEventListener('click', () => btn.closest('.po-edit-row').remove());
    });

    editBox.querySelector('#btn-po-edit-add').addEventListener('click', () => {
      const wrap = editBox.querySelector('#po-edit-rows');
      const div = document.createElement('div');
      div.className = 'item-row po-edit-row';
      div.innerHTML = `
        <select class="item-menu po-edit-menu" required>${menuOptionsHtml()}</select>
        <input type="number" class="item-qty po-edit-qty" min="1" value="1" required />
        <button type="button" class="btn-danger remove-row">x</button>
      `;
      div.querySelector('.remove-row').addEventListener('click', () => div.remove());
      wrap.appendChild(div);
    });

    editBox.querySelector('#btn-po-edit-cancel').addEventListener('click', () => {
      editBox.classList.add('hidden');
      editBox.innerHTML = '';
    });
  } catch (err) {
    showAlert(`Gagal memuat item PO: ${err.message}`, 'error');
  }
};

document.getElementById('po-edit-box')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const editBox = e.target;
  const poId = Number(editBox.dataset.poId);
  if (!poId) return;

  const merged = new Map();
  for (const row of editBox.querySelectorAll('.po-edit-row')) {
    const menuId = Number(row.querySelector('.po-edit-menu').value);
    const qty = Number(row.querySelector('.po-edit-qty').value);
    if (menuId > 0 && qty > 0) {
      merged.set(menuId, (merged.get(menuId) || 0) + qty);
    }
  }

  const nextItems = [...merged.entries()].map(([menu_id, quantity]) => ({ menu_id, quantity }));
  if (!nextItems.length) {
    return showAlert('PO harus memiliki minimal 1 item menu', 'error');
  }

  try {
    await sbDelete(`sub_po?po_id=eq.${poId}`);
    for (const it of nextItems) {
      await sbPost('sub_po', {
        po_id: poId,
        menu_id: it.menu_id,
        quantity: it.quantity,
      });
    }
    const totalQty = nextItems.reduce((sum, it) => sum + it.quantity, 0);
    await sbPatch(`sistem_po?po_id=eq.${poId}`, { quantity: totalQty });

    showAlert(`PO #${poId} berhasil diperbarui`);
    editBox.classList.add('hidden');
    editBox.innerHTML = '';
    await refreshData();
  } catch (err) {
    showAlert(`Gagal menyimpan perubahan PO: ${err.message}`, 'error');
  }
});

window.deletePo = async function (poId) {
  if (!confirm(`Yakin hapus PO #${poId}?`)) return;
  try {
    await sbDelete(`sub_po?po_id=eq.${poId}`).catch(() => {});
    await sbDelete(`sistem_po?po_id=eq.${poId}`);
    showAlert(`PO #${poId} berhasil dihapus`);
    document.getElementById('po-detail-box')?.classList.add('hidden');
    const editBox = document.getElementById('po-edit-box');
    if (editBox && Number(editBox.dataset.poId) === Number(poId)) {
      editBox.classList.add('hidden');
      editBox.innerHTML = '';
    }
    await refreshData();
  } catch (err) {
    showAlert(`Gagal hapus PO: ${err.message}`, 'error');
  }
};

document.getElementById('semi-existing-select')?.addEventListener('change', (e) => {
  const found = state.semiBahan.find((s) => String(s.id) === String(e.target.value));
  if (!found) return;
  document.getElementById('semi-nama-input').value = found.nama_bahan;
  document.getElementById('semi-satuan-input').value = found.satuan;
  document.getElementById('semi-safety-input').value = Number(found.safety_stock ?? 2);
});

document.getElementById('form-produksi-semi')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const existingId = document.getElementById('semi-existing-select').value;
  const namaBahan = String(raw.nama_bahan).trim();
  const satuan = String(raw.satuan).trim();
  const qtyDibuat = Number(raw.qty_dibuat);
  const safetyStock = Number(raw.safety_stock ?? 2);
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
  const safety_stock = Number(prompt('Safety stock:', b.safety_stock ?? 2));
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
    await sbDelete(`menu_bahan?bahan_id=eq.${id}`).catch(() => {});
    await sbDelete(`opname?bahan_id=eq.${id}`).catch(() => {});
    await sbDelete(`supply?bahan_id=eq.${id}`).catch(() => {});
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
  const safety_stock = Number(prompt('Safety stock:', s.safety_stock ?? 2));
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
    await sbDelete(`menu_bahan_setengah_jadi?semi_id=eq.${id}`).catch(() => {});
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
    document.getElementById('po-edit-box')?.classList.add('hidden');
    const box = document.getElementById('po-detail-box');
    box.classList.remove('hidden');
    box.innerHTML = `<strong>Detail PO #${poId}</strong><ul>${
      items.map((it) => `<li>${it.menu?.nama_menu ?? it.menu_id} x ${it.quantity} = Rp ${Number(it.subtotal).toLocaleString('id-ID')}</li>`).join('') || '<li>Kosong</li>'
    }</ul>`;
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

async function kurangiStokSemiDariInvoice(items) {
  for (const it of items) {
    const link = state.menuSemiMap[String(it.menu_id)];
    const menuObj = state.menu.find((m) => Number(m.menu_id) === Number(it.menu_id));

    let semiId = link?.semi_id;
    const qtyPerPorsi = Number(link?.qty_per_porsi || 1);

    if (!semiId && menuObj) {
      const matched = state.semiBahan.find(
        (s) => String(s.nama_bahan).toLowerCase() === String(menuObj.nama_menu).toLowerCase()
      );
      if (matched) semiId = matched.id;
    }

    if (!semiId) continue;
    const semiObj = state.semiBahan.find((s) => Number(s.id) === Number(semiId));
    if (!semiObj) continue;

    if (Boolean(link?.semi_id)) continue;

    const nextQty = Math.max(0, Number(semiObj.quantity) - Number(it.quantity) * qtyPerPorsi);
    await sbPatch(`bahan_setengah_jadi?id=eq.${semiId}`, { quantity: nextQty });
  }
}

async function refreshData() {
  try {
    const [customers, suppliers, bahan, semiBahan, menu, menuSemiRows, invoices, payments, opname, pos] = await Promise.all([
      sbGet('customer?select=*&order=nama_customer.asc'),
      sbGet('supplier?select=*&order=supplier_id.asc'),
      sbGet('bahan?select=*&order=bahan_id.asc'),
      sbGet('bahan_setengah_jadi?select=*&order=id.asc'),
      sbGet('menu?select=*&order=menu_id.asc'),
      sbGet('menu_bahan_setengah_jadi?select=*').catch(() => []),
      sbGet('invoice?select=*&order=invoice_id.desc'),
      sbGet('payment?select=*&order=payment_id.desc'),
      sbGet('opname?select=*&order=opname_id.desc'),
      sbGet('sistem_po?select=*&order=po_id.desc'),
    ]);

    const menuSemiMap = {};
    for (const row of Array.isArray(menuSemiRows) ? menuSemiRows : []) {
      menuSemiMap[String(row.menu_id)] = {
        semi_id: row.semi_id,
        qty_per_porsi: Number(row.qty_per_porsi || 1),
      };
    }

    state = { customers, suppliers, bahan, semiBahan, menu, menuSemiMap, invoices, payments, opname, pos };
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
    await kurangiStokSemiDariInvoice(items);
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
      safety_stock: Number(raw.safety_stock ?? 2),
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
