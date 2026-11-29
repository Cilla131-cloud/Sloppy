const SUPABASE_URL = 'https://tfcxnkeebdfwviaijgni.supabase.co';
const SUPABASE_KEY = 'sb_publishable_57V12X90kkjx_izwpcbLeA_w9OroR7U';
const REST_URL = `${SUPABASE_URL}/rest/v1`;
const SEMI_TABLE = 'bahan_setengah_jadi';

const MENU_SEMI_STORAGE_KEY = 'pos_menu_semi_map_v1';
const SAFETY_STORAGE_KEY = 'pos_safety_stock_map_v1';

let supportsDbSafetyStock = true;

function loadMenuSemiMap() {
  try {
    return JSON.parse(localStorage.getItem(MENU_SEMI_STORAGE_KEY) || '{}');
  } catch (_) {
    return {};
  }
}

function saveMenuSemiMap(map) {
  try {
    localStorage.setItem(MENU_SEMI_STORAGE_KEY, JSON.stringify(map));
  } catch (_) {}
}

function loadSafetyMap() {
  try {
    return JSON.parse(localStorage.getItem(SAFETY_STORAGE_KEY) || '{"bahan":{},"semi":{}}');
  } catch (_) {
    return { bahan: {}, semi: {} };
  }
}

function saveSafetyMap(map) {
  try {
    localStorage.setItem(SAFETY_STORAGE_KEY, JSON.stringify(map));
  } catch (_) {}
}

let state = {
  customers: [],
  suppliers: [],
  bahan: [],
  semiBahan: [],
  menu: [],
  menuBahan: [],
  invoices: [],
  payments: [],
  opname: [],
  pos: [],
};

function openTab(tabName) {
  if (!tabName) return;
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.id === `tab-${tabName}`);
  });
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-btn');
  if (btn && btn.dataset.tab) {
    e.preventDefault();
    openTab(btn.dataset.tab);
  }
});

function showAlert(message, type = 'success') {
  const el = document.getElementById('alert');
  if (!el) return;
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

function getSemiId(item) {
  return item.id ?? item.semi_bahan_id ?? item.bahan_setengah_jadi_id;
}

function getSafetyStock(type, id, dbValue) {
  if (dbValue !== undefined && dbValue !== null && dbValue !== '') {
    const n = Number(dbValue);
    if (!Number.isNaN(n)) return n;
  }
  const map = loadSafetyMap();
  const localVal = map[type]?.[String(id)];
  const n = Number(localVal);
  return Number.isNaN(n) ? 0 : n;
}

function setLocalSafetyStock(type, id, value) {
  const map = loadSafetyMap();
  if (!map[type]) map[type] = {};
  map[type][String(id)] = Number(value) || 0;
  saveSafetyMap(map);
}

async function persistSafetyStock(table, pathFilter, type, id, safetyValue) {
  const val = Number(safetyValue) || 0;
  setLocalSafetyStock(type, id, val);

  if (!supportsDbSafetyStock) return;
  try {
    await sbPatch(`${table}?${pathFilter}`, { safety_stock: val });
  } catch (err) {
    if (String(err.message || '').toLowerCase().includes('safety_stock')) {
      supportsDbSafetyStock = false;
    } else {
      throw err;
    }
  }
}

function renderSafetyAlert() {
  const box = document.getElementById('safety-alert-box');
  if (!box) return;

  const warnings = [];

  for (const s of state.semiBahan) {
    const sid = getSemiId(s);
    const stok = Number(s.quantity ?? 0);
    const safety = getSafetyStock('semi', sid, s.safety_stock);
    if (safety > 0 && stok <= safety) {
      warnings.push(`${s.nama_bahan} (tinggal ${stok} ${s.satuan}, safety ${safety})`);
    }
  }

  for (const b of state.bahan) {
    const stok = Number(b.quantity ?? 0);
    const safety = getSafetyStock('bahan', b.bahan_id, b.safety_stock);
    if (safety > 0 && stok <= safety) {
      warnings.push(`${b.nama_bahan} (tinggal ${stok} ${b.satuan}, safety ${safety})`);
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
    <ul class="safety-list">
      ${warnings.map((w) => `<li>- ${w}</li>`).join('')}
    </ul>
  `;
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
  if (!container) return;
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

function setHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

function renderAll() {
  renderSafetyAlert();

  setHtml(
    'pay-invoice-select',
    state.invoices
      .map(
        (i) =>
          `<option value="${i.invoice_id}">Invoice #${i.invoice_id} - Rp ${Number(i.harga_total).toLocaleString('id-ID')}</option>`
      )
      .join('')
  );

  setHtml(
    'po-customer-select',
    state.customers
      .map(
        (c) =>
          `<option value="${c.no_telepon}">${c.nama_customer} (${c.no_telepon})</option>`
      )
      .join('')
  );

  const bahanOpts = state.bahan
    .map(
      (b) =>
        `<option value="${b.bahan_id}">${b.nama_bahan} (${b.quantity} ${b.satuan})</option>`
    )
    .join('');
  setHtml('supply-bahan-select', bahanOpts);
  setHtml('opname-bahan-select', bahanOpts);
  setHtml('menu-bahan-select', `<option value="">-- Tanpa resep bahan baku --</option>${bahanOpts}`);
  setHtml('semi-bahan-baku-select', `<option value="">-- Tidak potong bahan baku --</option>${bahanOpts}`);

  const semiOpts = state.semiBahan
    .map((s) => {
      const sid = getSemiId(s);
      return `<option value="${sid}">${s.nama_bahan} (${s.quantity} ${s.satuan})</option>`;
    })
    .join('');
  setHtml('semi-existing-select', `<option value="">-- Buat Bahan Setengah Jadi Baru --</option>${semiOpts}`);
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

  const customerMap = Object.fromEntries(
    state.customers.map((c) => [c.no_telepon, c.nama_customer])
  );
  setHtml(
    'tbl-pos',
    state.pos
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
      .join('')
  );

  setHtml(
    'tbl-bahan',
    state.bahan
      .map((b) => {
        const safety = getSafetyStock('bahan', b.bahan_id, b.safety_stock);
        const isLow = safety > 0 && Number(b.quantity) <= safety;
        return `
      <tr class="${isLow ? 'row-danger' : ''}">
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
      .map(
        (o) =>
          `<tr><td>#${o.opname_id}</td><td>${o.nama_bahan_cek ?? o.bahan_id}</td><td>${o.stok_awal ?? '-'}</td><td>${o.stok_akhir}</td><td>${o.quantity ?? '-'}</td></tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-semi-bahan',
    state.semiBahan
      .map((s) => {
        const sid = getSemiId(s);
        const safety = getSafetyStock('semi', sid, s.safety_stock);
        const isLow = safety > 0 && Number(s.quantity) <= safety;
        return `
      <tr class="${isLow ? 'row-danger' : ''}">
        <td>${sid}</td>
        <td>${s.nama_bahan}</td>
        <td>${s.satuan}</td>
        <td>${s.quantity}</td>
        <td>${safety}</td>
        <td>
          <button type="button" class="btn-secondary" onclick="editSemiBahan(${sid})">Edit</button>
          <button type="button" class="btn-danger" onclick="deleteSemiBahan(${sid})">Hapus</button>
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
        (m) =>
          `<tr><td>${m.menu_id}</td><td>${m.nama_menu}</td><td>Rp ${Number(m.harga).toLocaleString('id-ID')}</td></tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-customer',
    state.customers
      .map(
        (c) =>
          `<tr><td>${c.no_telepon}</td><td>${c.nama_customer}</td><td>${c.alamat ?? '-'}</td></tr>`
      )
      .join('')
  );

  setHtml(
    'tbl-supplier',
    state.suppliers
      .map(
        (s) =>
          `<tr><td>${s.supplier_id}</td><td>${s.nama_supplier}</td><td>${s.no_telepon}</td></tr>`
      )
      .join('')
  );
}

document.getElementById('semi-existing-select')?.addEventListener('change', (e) => {
  const val = e.target.value;
  const namaEl = document.getElementById('semi-nama-input');
  const satuanEl = document.getElementById('semi-satuan-input');
  const safetyEl = document.getElementById('semi-safety-input');
  if (!val) return;

  const found = state.semiBahan.find((s) => String(getSemiId(s)) === String(val));
  if (found) {
    if (namaEl) namaEl.value = found.nama_bahan;
    if (satuanEl) satuanEl.value = found.satuan;
    if (safetyEl) safetyEl.value = getSafetyStock('semi', getSemiId(found), found.safety_stock);
  }
});

document.getElementById('form-semi-bahan')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const existingId = document.getElementById('semi-existing-select')?.value;
  const namaBahan = String(raw.nama_bahan || '').trim();
  const satuan = String(raw.satuan || '').trim();
  const qtyDibuat = Number(raw.qty_dibuat || 0);
  const safetyStock = Number(raw.safety_stock || 0);
  const bahanId = Number(raw.bahan_id || 0);
  const qtyBahanPakai = Number(raw.qty_bahan_pakai || 0);

  if (!namaBahan || !satuan || Number.isNaN(qtyDibuat) || qtyDibuat <= 0) {
    return showAlert('Nama, satuan, dan jumlah dibuat wajib diisi dengan benar', 'error');
  }

  let bahanObj = null;
  let sisaBahan = null;
  if (bahanId > 0 && qtyBahanPakai > 0) {
    bahanObj = state.bahan.find((b) => Number(b.bahan_id) === bahanId);
    if (!bahanObj) return showAlert('Bahan baku tidak ditemukan', 'error');
    sisaBahan = Number(bahanObj.quantity) - qtyBahanPakai;
    if (sisaBahan < 0) {
      return showAlert(
        `Stok ${bahanObj.nama_bahan} cuma ${bahanObj.quantity} ${bahanObj.satuan}, tidak cukup untuk ${qtyBahanPakai} ${bahanObj.satuan}`,
        'error'
      );
    }
  }

  try {
    const existingItem =
      (existingId && state.semiBahan.find((s) => String(getSemiId(s)) === String(existingId))) ||
      state.semiBahan.find((s) => String(s.nama_bahan).toLowerCase() === namaBahan.toLowerCase());

    let targetSemiId = null;
    if (existingItem) {
      targetSemiId = getSemiId(existingItem);
      const stokBaru = Number(existingItem.quantity) + qtyDibuat;
      await sbPatch(`${SEMI_TABLE}?id=eq.${encodeURIComponent(targetSemiId)}`, {
        nama_bahan: namaBahan,
        satuan,
        quantity: stokBaru,
      });
    } else {
      const [created] = await sbPost(SEMI_TABLE, {
        nama_bahan: namaBahan,
        satuan,
        quantity: qtyDibuat,
      });
      targetSemiId = created ? getSemiId(created) : null;
    }

    if (targetSemiId !== null) {
      await persistSafetyStock(
        SEMI_TABLE,
        `id=eq.${encodeURIComponent(targetSemiId)}`,
        'semi',
        targetSemiId,
        safetyStock
      );
    }

    if (bahanObj && sisaBahan !== null) {
      await sbPatch(`bahan?bahan_id=eq.${encodeURIComponent(bahanId)}`, {
        quantity: sisaBahan,
      });
    }

    showAlert(
      bahanObj && sisaBahan !== null
        ? `${namaBahan} +${qtyDibuat} ${satuan}, stok ${bahanObj.nama_bahan} turun ${qtyBahanPakai} (sisa ${sisaBahan})`
        : `Stok ${namaBahan} bertambah +${qtyDibuat} ${satuan}`
    );
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(`Gagal proses bahan setengah jadi: ${err.message}`, 'error');
  }
});

async function kurangiStokSemiDariInvoice(items) {
  const map = loadMenuSemiMap();
  for (const it of items) {
    const menuObj = state.menu.find((m) => Number(m.menu_id) === Number(it.menu_id));
    let link = map[String(it.menu_id)];

    if (!link && menuObj) {
      const matchedSemi = state.semiBahan.find(
        (s) => String(s.nama_bahan).toLowerCase() === String(menuObj.nama_menu).toLowerCase()
      );
      if (matchedSemi) {
        link = { semi_id: getSemiId(matchedSemi), qty_per_porsi: 1 };
      }
    }

    if (!link || !link.semi_id) continue;
    const semiObj = state.semiBahan.find((s) => Number(getSemiId(s)) === Number(link.semi_id));
    if (!semiObj) continue;

    const totalPotong = Number(it.quantity) * Number(link.qty_per_porsi || 1);
    const stokBaru = Math.max(0, Number(semiObj.quantity) - totalPotong);
    const sid = getSemiId(semiObj);

    await sbPatch(`${SEMI_TABLE}?id=eq.${encodeURIComponent(sid)}`, {
      quantity: stokBaru,
    });
  }
}

window.editBahan = async function (bahanId) {
  const b = state.bahan.find((item) => Number(item.bahan_id) === Number(bahanId));
  if (!b) return;

  const namaBahan = prompt('Edit Nama Bahan Baku:', b.nama_bahan);
  if (namaBahan === null || !namaBahan.trim()) return;

  const satuan = prompt('Edit Satuan (gram / ml / pcs):', b.satuan);
  if (satuan === null || !satuan.trim()) return;

  const qtyInput = prompt('Edit Stok:', b.quantity);
  if (qtyInput === null) return;
  const quantity = Number(qtyInput);
  if (Number.isNaN(quantity) || quantity < 0) {
    return showAlert('Stok harus berupa angka 0 atau lebih', 'error');
  }

  const currentSafety = getSafetyStock('bahan', bahanId, b.safety_stock);
  const safetyInput = prompt('Edit Safety Stock (Batas Aman):', currentSafety);
  if (safetyInput === null) return;
  const safetyStock = Number(safetyInput);
  if (Number.isNaN(safetyStock) || safetyStock < 0) {
    return showAlert('Safety stock harus berupa angka 0 atau lebih', 'error');
  }

  try {
    await sbPatch(`bahan?bahan_id=eq.${encodeURIComponent(bahanId)}`, {
      nama_bahan: namaBahan.trim(),
      satuan: satuan.trim(),
      quantity,
    });
    await persistSafetyStock(
      'bahan',
      `bahan_id=eq.${encodeURIComponent(bahanId)}`,
      'bahan',
      bahanId,
      safetyStock
    );
    showAlert('Data bahan baku & safety stock berhasil diperbarui');
    await refreshData();
  } catch (err) {
    showAlert(`Gagal edit bahan: ${err.message}`, 'error');
  }
};

window.deleteBahan = async function (bahanId) {
  const b = state.bahan.find((item) => Number(item.bahan_id) === Number(bahanId));
  const label = b ? `${b.nama_bahan} (#${bahanId})` : `Bahan #${bahanId}`;
  if (!confirm(`Yakin ingin menghapus ${label}?`)) return;

  try {
    await sbDelete(`bahan?bahan_id=eq.${encodeURIComponent(bahanId)}`);
    setLocalSafetyStock('bahan', bahanId, 0);
    showAlert('Data bahan baku berhasil dihapus');
    await refreshData();
  } catch (err) {
    showAlert(`Gagal hapus bahan: ${err.message}`, 'error');
  }
};

window.editSemiBahan = async function (semiId) {
  const s = state.semiBahan.find((item) => Number(getSemiId(item)) === Number(semiId));
  if (!s) return;

  const namaBahan = prompt('Edit Nama Bahan Setengah Jadi:', s.nama_bahan);
  if (namaBahan === null || !namaBahan.trim()) return;

  const satuan = prompt('Edit Satuan (porsi / pcs):', s.satuan);
  if (satuan === null || !satuan.trim()) return;

  const qtyInput = prompt('Edit Stok Saat Ini:', s.quantity);
  if (qtyInput === null) return;
  const quantity = Number(qtyInput);
  if (Number.isNaN(quantity) || quantity < 0) {
    return showAlert('Stok harus berupa angka 0 atau lebih', 'error');
  }

  const currentSafety = getSafetyStock('semi', semiId, s.safety_stock);
  const safetyInput = prompt('Edit Safety Stock (Batas Aman):', currentSafety);
  if (safetyInput === null) return;
  const safetyStock = Number(safetyInput);
  if (Number.isNaN(safetyStock) || safetyStock < 0) {
    return showAlert('Safety stock harus berupa angka 0 atau lebih', 'error');
  }

  try {
    await sbPatch(`${SEMI_TABLE}?id=eq.${encodeURIComponent(semiId)}`, {
      nama_bahan: namaBahan.trim(),
      satuan: satuan.trim(),
      quantity,
    });
    await persistSafetyStock(
      SEMI_TABLE,
      `id=eq.${encodeURIComponent(semiId)}`,
      'semi',
      semiId,
      safetyStock
    );
    showAlert('Bahan setengah jadi & safety stock berhasil diperbarui');
    await refreshData();
  } catch (err) {
    showAlert(`Gagal edit bahan setengah jadi: ${err.message}`, 'error');
  }
};

window.deleteSemiBahan = async function (semiId) {
  const s = state.semiBahan.find((item) => Number(getSemiId(item)) === Number(semiId));
  const label = s ? `${s.nama_bahan} (#${semiId})` : `Bahan Setengah Jadi #${semiId}`;
  if (!confirm(`Yakin ingin menghapus ${label}?`)) return;

  try {
    await sbDelete(`${SEMI_TABLE}?id=eq.${encodeURIComponent(semiId)}`);
    setLocalSafetyStock('semi', semiId, 0);
    showAlert('Bahan setengah jadi berhasil dihapus');
    await refreshData();
  } catch (err) {
    showAlert(`Gagal hapus bahan setengah jadi: ${err.message}`, 'error');
  }
};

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
    if (!box) return;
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
    if (!box) return;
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
    const [customers, suppliers, bahan, semiBahan, menu, menuBahan, invoices, payments, opname, pos] =
      await Promise.all([
        sbGet('customer?select=*&order=nama_customer.asc'),
        sbGet('supplier?select=*&order=supplier_id.asc'),
        sbGet('bahan?select=*&order=bahan_id.asc'),
        sbGet(`${SEMI_TABLE}?select=*&order=id.asc`).catch(() => []),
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
      semiBahan: Array.isArray(semiBahan) ? semiBahan : [],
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

document.getElementById('btn-add-inv-row')?.addEventListener('click', () => addItemRow('invoice-items'));
document.getElementById('btn-add-po-row')?.addEventListener('click', () => addItemRow('po-items'));

document.getElementById('form-invoice')?.addEventListener('submit', async (e) => {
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

    await kurangiStokSemiDariInvoice(items);

    showAlert(`Invoice #${createdInvoice.invoice_id} berhasil disimpan & stok diperbarui`);
    setHtml('invoice-items', '');
    addItemRow('invoice-items');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-payment')?.addEventListener('submit', async (e) => {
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

document.getElementById('form-po')?.addEventListener('submit', async (e) => {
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
    setHtml('po-items', '');
    addItemRow('po-items');
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-bahan')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  const safetyStock = Number(raw.safety_stock || 0);
  try {
    const [created] = await sbPost('bahan', {
      nama_bahan: raw.nama_bahan,
      satuan: raw.satuan,
      quantity: Number(raw.quantity || 0),
    });
    if (created?.bahan_id !== undefined) {
      await persistSafetyStock(
        'bahan',
        `bahan_id=eq.${encodeURIComponent(created.bahan_id)}`,
        'bahan',
        created.bahan_id,
        safetyStock
      );
    }
    showAlert('Bahan baku berhasil ditambahkan');
    e.target.reset();
    await refreshData();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('form-supply')?.addEventListener('submit', async (e) => {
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

document.getElementById('form-opname')?.addEventListener('submit', async (e) => {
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

document.getElementById('form-menu')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target).entries());
  try {
    const [createdMenu] = await sbPost('menu', {
      nama_menu: raw.nama_menu,
      harga: Number(raw.harga),
    });

    const semiId = Number(raw.semi_id || 0);
    const qtySemi = Number(raw.qty_semi || 1);
    if (semiId > 0 && createdMenu?.menu_id) {
      const map = loadMenuSemiMap();
      map[String(createdMenu.menu_id)] = {
        semi_id: semiId,
        qty_per_porsi: qtySemi > 0 ? qtySemi : 1,
      };
      saveMenuSemiMap(map);
    }

    const bahanId = Number(raw.bahan_id || 0);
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

document.getElementById('form-customer')?.addEventListener('submit', async (e) => {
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

document.getElementById('form-supplier')?.addEventListener('submit', async (e) => {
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

(async () => {
  try {
    await refreshData();
  } finally {
    addItemRow('invoice-items');
    addItemRow('po-items');
  }
})();
