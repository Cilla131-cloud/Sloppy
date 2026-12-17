<?php
// =====================================================
// Sloppy API - XAMPP (Apache + MySQL/MariaDB)
// Akses lewat: http://localhost/Sloppy/
// =====================================================
header('Content-Type: application/json; charset=utf-8');
ini_set('display_errors', '0');   // jangan bocorkan warning PHP ke JSON
error_reporting(E_ALL);

// Konfigurasi default XAMPP: user root, password KOSONG.
// Kalau kamu sudah set password root di phpMyAdmin, isi di $pass.
$host = 'localhost';
$user = 'root';
$pass = '';
$db   = 'sloppyy';

class ApiError extends Exception {
    public function __construct(string $msg, int $code = 400) {
        parent::__construct($msg, $code);
    }
}

function respond(array $data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $pdo = new PDO(
        "mysql:host=$host;port=$port;dbname=$db;charset=utf8mb4",
        $user,
        $pass,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]
    );
} catch (PDOException $e) {
    respond(['ok' => false, 'message' => 'Koneksi database gagal. Pastikan MySQL di XAMPP menyala & database "sloppy" sudah siap. Detail: ' . $e->getMessage()], 500);
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$input  = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) $input = [];

// ---------- helper ----------
function rows(PDO $pdo, string $sql, array $params = []): array {
    $st = $pdo->prepare($sql);
    $st->execute($params);
    return array_map(fn($r) => array_change_key_case($r, CASE_LOWER), $st->fetchAll());
}

function table_exists(PDO $pdo, string $table): bool {
    $st = $pdo->prepare("
        SELECT COUNT(*)
        FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = ?
    ");
    $st->execute([$table]);
    return (int)$st->fetchColumn() > 0;
}

function req_text(array $in, string $key, string $label): string {
    $v = trim((string)($in[$key] ?? ''));
    if ($v === '') throw new ApiError("$label wajib diisi");
    return $v;
}

function num(array $in, string $key, float $default = 0): float {
    $v = $in[$key] ?? '';
    return ($v === '' || $v === null) ? $default : (float)$v;
}

// gabungkan item menu duplikat, buang yang qty <= 0
function normalize_items($items): array {
    $merged = [];
    foreach ((array)$items as $it) {
        $mid = (int)($it['menu_id'] ?? 0);
        $qty = (int)($it['quantity'] ?? 0);
        if ($mid > 0 && $qty > 0) $merged[$mid] = ($merged[$mid] ?? 0) + $qty;
    }
    if (!$merged) throw new ApiError('Pilih minimal 1 menu');
    return $merged;
}

// simpan item ke sub_invoice / sub_po dengan subtotal = harga * qty
function insert_sub(PDO $pdo, string $table, string $idCol, int $id, array $items): void {
    $price = $pdo->prepare("SELECT harga FROM menu WHERE menu_id = ?");
    $ins   = $pdo->prepare("INSERT INTO $table ($idCol, menu_id, quantity, subtotal) VALUES (?, ?, ?, ?)");
    foreach ($items as $menuId => $qty) {
        $price->execute([$menuId]);
        $harga = $price->fetchColumn();
        if ($harga === false) throw new ApiError("Menu #$menuId tidak ditemukan");
        $ins->execute([$id, $menuId, $qty, (float)$harga * $qty]);
    }
}

function recalc_invoice(PDO $pdo, int $invoiceId): void {
    $pdo->prepare("
        UPDATE invoice SET
          quantity    = (SELECT COALESCE(SUM(quantity), 0) FROM sub_invoice WHERE invoice_id = ?),
          harga_total = (SELECT COALESCE(SUM(subtotal), 0) FROM sub_invoice WHERE invoice_id = ?)
        WHERE invoice_id = ?
    ")->execute([$invoiceId, $invoiceId, $invoiceId]);
}

function recalc_po(PDO $pdo, int $poId): void {
    $pdo->prepare("
        UPDATE sistem_po SET quantity = (SELECT COALESCE(SUM(quantity), 0) FROM sub_po WHERE po_id = ?)
        WHERE po_id = ?
    ")->execute([$poId, $poId]);
}

// $sign = -1 -> kurangi stok (penjualan), +1 -> kembalikan stok (hapus/edit invoice)
function apply_stock(PDO $pdo, array $items, int $sign): void {
    $hasSemiLink = table_exists($pdo, 'menu_bahan_setengah_jadi') && table_exists($pdo, 'bahan_setengah_jadi');
    $semiLinks   = $hasSemiLink
        ? $pdo->prepare("SELECT semi_id, qty_per_porsi FROM menu_bahan_setengah_jadi WHERE menu_id = ?")
        : null;
    $upSemi      = $hasSemiLink
        ? $pdo->prepare("UPDATE bahan_setengah_jadi SET quantity = GREATEST(0, quantity + ?) WHERE bsj_ID = ?")
        : null;

    $bahanLinks  = $pdo->prepare("SELECT bahan_id, quantity FROM menu_bahan WHERE menu_id = ?");
    $upBahan     = $pdo->prepare("UPDATE bahan SET quantity = GREATEST(0, quantity + ?) WHERE bahan_id = ?");

    foreach ($items as $menuId => $qty) {
        if ($semiLinks && $upSemi) {
            $semiLinks->execute([$menuId]);
            foreach ($semiLinks->fetchAll() as $l) {
                $upSemi->execute([$sign * $qty * (float)$l['qty_per_porsi'], $l['semi_id']]);
            }
        }
        $bahanLinks->execute([$menuId]);
        foreach ($bahanLinks->fetchAll() as $l) {
            $upBahan->execute([$sign * $qty * (float)$l['quantity'], $l['bahan_id']]);
        }
    }
}

function invoice_items(PDO $pdo, int $invoiceId): array {
    $st = $pdo->prepare("SELECT menu_id, quantity FROM sub_invoice WHERE invoice_id = ?");
    $st->execute([$invoiceId]);
    $out = [];
    foreach ($st->fetchAll() as $r) $out[(int)$r['menu_id']] = (int)$r['quantity'];
    return $out;
}

function require_row(PDO $pdo, string $sql, array $params, string $msg): void {
    $st = $pdo->prepare($sql);
    $st->execute($params);
    if ($st->fetchColumn() === false) throw new ApiError($msg, 404);
}

// ---------- rekap dashboard ----------
// $from = tanggal awal (termasuk), $to = tanggal akhir (tidak termasuk), format Y-m-d
function dash_period(PDO $pdo, string $from, string $to): array {
    $p = [$from, $to];

    $invoice = rows($pdo, "
        SELECT COUNT(*) AS jumlah,
               COALESCE(SUM(harga_total), 0) AS omzet,
               COALESCE(SUM(quantity), 0)    AS item
        FROM invoice
        WHERE tanggal_invoice >= ? AND tanggal_invoice < ?", $p)[0];

    $belum = rows($pdo, "
        SELECT COUNT(*) AS jumlah, COALESCE(SUM(i.harga_total), 0) AS total
        FROM invoice i
        WHERE i.tanggal_invoice >= ? AND i.tanggal_invoice < ?
          AND NOT EXISTS (SELECT 1 FROM payment pay WHERE pay.invoice_id = i.invoice_id)", $p)[0];

    $pembayaran = rows($pdo, "
        SELECT metode, COUNT(*) AS jumlah, COALESCE(SUM(total), 0) AS total
        FROM payment
        WHERE tanggal >= ? AND tanggal < ?
        GROUP BY metode
        ORDER BY total DESC", $p);

    $menu = rows($pdo, "
        SELECT m.nama_menu, SUM(si.quantity) AS qty, SUM(si.subtotal) AS omzet
        FROM sub_invoice si
        JOIN invoice i ON i.invoice_id = si.invoice_id
        JOIN menu m    ON m.menu_id    = si.menu_id
        WHERE i.tanggal_invoice >= ? AND i.tanggal_invoice < ?
        GROUP BY m.menu_id, m.nama_menu
        ORDER BY qty DESC, omzet DESC
        LIMIT 5", $p);

    $poMasuk = rows($pdo, "
        SELECT COUNT(*) AS jumlah, COALESCE(SUM(quantity), 0) AS item
        FROM sistem_po WHERE tanggal_order >= ? AND tanggal_order < ?", $p)[0];

    $poAmbil = rows($pdo, "
        SELECT COUNT(*) AS jumlah, COALESCE(SUM(quantity), 0) AS item
        FROM sistem_po WHERE tanggal_pengambilan >= ? AND tanggal_pengambilan < ?", $p)[0];

    $supply = rows($pdo, "
        SELECT COUNT(*) AS jumlah FROM supply WHERE tanggal >= ? AND tanggal < ?", $p)[0];

    $produksi = table_exists($pdo, 'produksi_semi_bahan')
        ? rows($pdo, "
            SELECT COUNT(*) AS jumlah, COALESCE(SUM(qty_dibuat), 0) AS dibuat
            FROM produksi_semi_bahan WHERE tanggal >= ? AND tanggal < ?", $p)[0]
        : ['jumlah' => 0, 'dibuat' => 0];

    return [
        'invoice'     => $invoice,
        'belum_bayar' => $belum,
        'uang_masuk'  => array_sum(array_map(fn($r) => (float)$r['total'], $pembayaran)),
        'pembayaran'  => $pembayaran,
        'menu'        => $menu,
        'po_masuk'    => $poMasuk,
        'po_ambil'    => $poAmbil,
        'supply'      => $supply,
        'produksi'    => $produksi,
    ];
}
// ---------- routing ----------
try {
    if ($method === 'GET') {
        switch ($action) {
            case 'bootstrap':
                $semiRows = table_exists($pdo, 'bahan_setengah_jadi')
                    ? rows($pdo, "
                        SELECT
                          bsj_ID AS id,
                          nama_bsj AS nama_bahan,
                          satuan,
                          quantity,
                          safety_stock
                        FROM bahan_setengah_jadi
                        ORDER BY nama_bsj
                    ")
                    : [];

                respond([
                    'ok'         => true,
                    'customers'  => rows($pdo, "SELECT * FROM customer ORDER BY nama_customer"),
                    'suppliers'  => rows($pdo, "SELECT * FROM supplier ORDER BY nama_supplier"),
                    'bahan'      => rows($pdo, "SELECT * FROM bahan ORDER BY nama_bahan"),
                    'semi'       => $semiRows,
                    'menu'       => rows($pdo, "SELECT * FROM menu ORDER BY nama_menu"),
                    'invoices'   => rows($pdo, "
                        SELECT i.*, (SELECT COUNT(*) FROM payment p WHERE p.invoice_id = i.invoice_id) AS sudah_bayar
                        FROM invoice i ORDER BY i.invoice_id DESC"),
                    'payments'   => rows($pdo, "SELECT * FROM payment ORDER BY payment_id DESC"),
                    'opname'     => rows($pdo, "
                        SELECT o.*, b.nama_bahan FROM opname o
                        JOIN bahan b ON b.bahan_id = o.bahan_id
                        ORDER BY o.opname_id DESC"),
                    'pos'        => rows($pdo, "
                        SELECT p.*, c.nama_customer FROM sistem_po p
                        JOIN customer c ON c.no_telepon = p.no_telepon
                        ORDER BY p.po_id DESC"),
                ]);

            case 'invoice_detail':
                respond(['ok' => true, 'items' => rows($pdo, "
                    SELECT si.*, m.nama_menu, m.harga FROM sub_invoice si
                    JOIN menu m ON m.menu_id = si.menu_id
                    WHERE si.invoice_id = ? ORDER BY m.nama_menu", [(int)($_GET['invoice_id'] ?? 0)])]);

            case 'po_detail':
                respond(['ok' => true, 'items' => rows($pdo, "
                    SELECT sp.*, m.nama_menu, m.harga FROM sub_po sp
                    JOIN menu m ON m.menu_id = sp.menu_id
                    WHERE sp.po_id = ? ORDER BY m.nama_menu", [(int)($_GET['po_id'] ?? 0)])]);
            case 'dashboard':
                $date = (string)($_GET['date'] ?? '');
                $d0 = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
                if (!$d0 || $d0->format('Y-m-d') !== $date) $d0 = new DateTimeImmutable('today');

                $month = (string)($_GET['month'] ?? '');
                $m0 = DateTimeImmutable::createFromFormat('!Y-m-d', $month . '-01');
                if (!$m0 || $m0->format('Y-m') !== $month) $m0 = new DateTimeImmutable('first day of this month midnight');

                $fmt = fn(DateTimeImmutable $d) => $d->format('Y-m-d');

                $mFrom = $fmt($m0);
                $mTo   = $fmt($m0->modify('+1 month'));

                respond([
                    'ok'    => true,
                    'date'  => $fmt($d0),
                    'month' => $m0->format('Y-m'),
                    'harian' => array_merge(
                        dash_period($pdo, $fmt($d0), $fmt($d0->modify('+1 day'))),
                        ['daftar_invoice' => rows($pdo, "
                            SELECT i.invoice_id, i.tanggal_invoice, i.quantity, i.harga_total,
                                   (SELECT COUNT(*) FROM payment p WHERE p.invoice_id = i.invoice_id) AS sudah_bayar
                            FROM invoice i
                            WHERE i.tanggal_invoice >= ? AND i.tanggal_invoice < ?
                            ORDER BY i.invoice_id DESC
                            LIMIT 100", [$fmt($d0), $fmt($d0->modify('+1 day'))])]
                    ),
                    'kemarin' => dash_period($pdo, $fmt($d0->modify('-1 day')), $fmt($d0)),
                    'bulanan' => array_merge(
                        dash_period($pdo, $mFrom, $mTo),
                        ['per_hari' => rows($pdo, "
                            SELECT DATE(tanggal_invoice) AS tgl, COUNT(*) AS jumlah,
                                   COALESCE(SUM(harga_total), 0) AS omzet
                            FROM invoice
                            WHERE tanggal_invoice >= ? AND tanggal_invoice < ?
                            GROUP BY DATE(tanggal_invoice)
                            ORDER BY tgl", [$mFrom, $mTo])]
                    ),
                    'bulan_lalu' => dash_period($pdo, $fmt($m0->modify('-1 month')), $mFrom),
                ]);
            default:
                throw new ApiError('Action GET tidak dikenal');
        }
    }

    if ($method === 'POST') {
        $pdo->beginTransaction();

        switch ($action) {
            // ----- customer -----
            case 'add_customer':
                $pdo->prepare("INSERT INTO customer (no_telepon, nama_customer, alamat) VALUES (?, ?, ?)")->execute([
                    req_text($input, 'no_telepon', 'No. telepon'),
                    req_text($input, 'nama_customer', 'Nama customer'),
                    trim((string)($input['alamat'] ?? '')) ?: null,
                ]);
                $msg = 'Customer tersimpan';
                break;

            case 'update_customer':
                $pdo->prepare("UPDATE customer SET nama_customer = ?, alamat = ? WHERE no_telepon = ?")->execute([
                    req_text($input, 'nama_customer', 'Nama customer'),
                    trim((string)($input['alamat'] ?? '')) ?: null,
                    req_text($input, 'no_telepon', 'No. telepon'),
                ]);
                $msg = 'Customer diperbarui';
                break;

            case 'delete_customer':
                $pdo->prepare("DELETE FROM customer WHERE no_telepon = ?")->execute([req_text($input, 'no_telepon', 'No. telepon')]);
                $msg = 'Customer dihapus';
                break;

            // ----- supplier -----
            case 'add_supplier':
                $pdo->prepare("INSERT INTO supplier (nama_supplier, alamat, no_telepon) VALUES (?, ?, ?)")->execute([
                    req_text($input, 'nama_supplier', 'Nama supplier'),
                    trim((string)($input['alamat'] ?? '')) ?: null,
                    req_text($input, 'no_telepon', 'No. telepon'),
                ]);
                $msg = 'Supplier tersimpan';
                break;

            case 'update_supplier':
                $pdo->prepare("UPDATE supplier SET nama_supplier = ?, alamat = ?, no_telepon = ? WHERE supplier_id = ?")->execute([
                    req_text($input, 'nama_supplier', 'Nama supplier'),
                    trim((string)($input['alamat'] ?? '')) ?: null,
                    req_text($input, 'no_telepon', 'No. telepon'),
                    (int)($input['supplier_id'] ?? 0),
                ]);
                $msg = 'Supplier diperbarui';
                break;

            case 'delete_supplier':
                $pdo->prepare("DELETE FROM supplier WHERE supplier_id = ?")->execute([(int)($input['supplier_id'] ?? 0)]);
                $msg = 'Supplier dihapus';
                break;

            // ----- bahan baku -----
            case 'add_bahan':
                $pdo->prepare("INSERT INTO bahan (nama_bahan, satuan, quantity, safety_stock) VALUES (?, ?, ?, ?)")->execute([
                    req_text($input, 'nama_bahan', 'Nama bahan'),
                    req_text($input, 'satuan', 'Satuan'),
                    max(0, num($input, 'quantity')),
                    max(0, num($input, 'safety_stock', 2)),
                ]);
                $msg = 'Bahan baku tersimpan';
                break;

            case 'update_bahan':
                $pdo->prepare("UPDATE bahan SET nama_bahan = ?, satuan = ?, quantity = ?, safety_stock = ? WHERE bahan_id = ?")->execute([
                    req_text($input, 'nama_bahan', 'Nama bahan'),
                    req_text($input, 'satuan', 'Satuan'),
                    max(0, num($input, 'quantity')),
                    max(0, num($input, 'safety_stock', 2)),
                    (int)($input['bahan_id'] ?? 0),
                ]);
                $msg = 'Bahan baku diperbarui';
                break;

            case 'delete_bahan':
                $pdo->prepare("DELETE FROM bahan WHERE bahan_id = ?")->execute([(int)($input['bahan_id'] ?? 0)]);
                $msg = 'Bahan baku dihapus';
                break;

            // ----- bahan setengah jadi -----
            case 'produce_semi':
                if (!table_exists($pdo, 'bahan_setengah_jadi')) {
                    throw new ApiError('Tabel bahan_setengah_jadi belum ada di database.');
                }
                $nama   = req_text($input, 'nama_bahan', 'Nama bahan setengah jadi');
                $satuan = req_text($input, 'satuan', 'Satuan');
                $safety = max(0, num($input, 'safety_stock', 2));
                $qtyBuat = num($input, 'qty_dibuat');
                if ($qtyBuat <= 0) throw new ApiError('Jumlah dibuat harus lebih dari 0');

                $bahanId = (int)($input['bahan_id'] ?? 0);
                $qtyPakai = num($input, 'qty_bahan_pakai');
                $potong = $bahanId > 0 && $qtyPakai > 0;

                $semiId = (int)($input['semi_id'] ?? 0);
                if (!$semiId) {
                    $st = $pdo->prepare("SELECT bsj_ID FROM bahan_setengah_jadi WHERE LOWER(nama_bsj) = LOWER(?) LIMIT 1");
                    $st->execute([$nama]);
                    $semiId = (int)$st->fetchColumn();
                }
                if ($semiId) {
                    $pdo->prepare("UPDATE bahan_setengah_jadi SET nama_bsj = ?, satuan = ?, safety_stock = ? WHERE bsj_ID = ?")
                        ->execute([$nama, $satuan, $safety, $semiId]);
                } else {
                    $pdo->prepare("INSERT INTO bahan_setengah_jadi (nama_bsj, satuan, quantity, safety_stock) VALUES (?, ?, 0, ?)")
                        ->execute([$nama, $satuan, $safety]);
                    $semiId = (int)$pdo->lastInsertId();
                }

                if ($potong) {
                    $st = $pdo->prepare("SELECT nama_bahan, quantity, satuan FROM bahan WHERE bahan_id = ? FOR UPDATE");
                    $st->execute([$bahanId]);
                    $b = $st->fetch();
                    if (!$b) throw new ApiError('Bahan baku tidak ditemukan', 404);
                    if ((float)$b['quantity'] < $qtyPakai) {
                        throw new ApiError("Stok {$b['nama_bahan']} cuma {$b['quantity']} {$b['satuan']}, tidak cukup untuk dipakai $qtyPakai");
                    }
                    $pdo->prepare("UPDATE bahan SET quantity = quantity - ? WHERE bahan_id = ?")->execute([$qtyPakai, $bahanId]);
                }

                $pdo->prepare("UPDATE bahan_setengah_jadi SET quantity = quantity + ? WHERE bsj_ID = ?")->execute([$qtyBuat, $semiId]);
                if (table_exists($pdo, 'produksi_semi_bahan')) {
                    $pdo->prepare("INSERT INTO produksi_semi_bahan (semi_id, qty_dibuat, bahan_id, qty_bahan_pakai) VALUES (?, ?, ?, ?)")
                        ->execute([$semiId, $qtyBuat, $potong ? $bahanId : null, $potong ? $qtyPakai : 0]);
                }
                $msg = 'Produksi tersimpan, stok bahan setengah jadi bertambah' . ($potong ? ' & bahan baku terpotong' : '');
                break;

            case 'update_semi':
                $pdo->prepare("UPDATE bahan_setengah_jadi SET nama_bsj = ?, satuan = ?, quantity = ?, safety_stock = ? WHERE bsj_ID = ?")->execute([
                    req_text($input, 'nama_bahan', 'Nama bahan'),
                    req_text($input, 'satuan', 'Satuan'),
                    max(0, num($input, 'quantity')),
                    max(0, num($input, 'safety_stock', 2)),
                    (int)($input['id'] ?? 0),
                ]);
                $msg = 'Bahan setengah jadi diperbarui';
                break;

            case 'delete_semi':
                $pdo->prepare("DELETE FROM bahan_setengah_jadi WHERE bsj_ID = ?")->execute([(int)($input['id'] ?? 0)]);
                $msg = 'Bahan setengah jadi dihapus';
                break;

            // ----- menu -----
            case 'add_menu':
                $pdo->prepare("INSERT INTO menu (nama_menu, harga) VALUES (?, ?)")->execute([
                    req_text($input, 'nama_menu', 'Nama menu'),
                    max(0, num($input, 'harga')),
                ]);
                $menuId = (int)$pdo->lastInsertId();

                $semiId  = (int)($input['semi_id'] ?? 0);
                $qtySemi = num($input, 'qty_semi', 1);
                if ($semiId > 0 && table_exists($pdo, 'menu_bahan_setengah_jadi')) {
                    $pdo->prepare("INSERT INTO menu_bahan_setengah_jadi (menu_id, semi_id, qty_per_porsi) VALUES (?, ?, ?)")
                        ->execute([$menuId, $semiId, $qtySemi > 0 ? $qtySemi : 1]);
                }

                $bahanId  = (int)($input['bahan_id'] ?? 0);
                $qtyBahan = num($input, 'qty_bahan');
                if ($bahanId > 0 && $qtyBahan > 0) {
                    $st = $pdo->prepare("SELECT satuan FROM bahan WHERE bahan_id = ?");
                    $st->execute([$bahanId]);
                    $satuan = $st->fetchColumn();
                    if ($satuan === false) throw new ApiError('Bahan baku tidak ditemukan', 404);
                    $pdo->prepare("INSERT INTO menu_bahan (menu_id, bahan_id, quantity, satuan) VALUES (?, ?, ?, ?)")
                        ->execute([$menuId, $bahanId, $qtyBahan, $satuan]);
                }
                $msg = 'Menu tersimpan';
                break;

            case 'update_menu':
                $pdo->prepare("UPDATE menu SET nama_menu = ?, harga = ? WHERE menu_id = ?")->execute([
                    req_text($input, 'nama_menu', 'Nama menu'),
                    max(0, num($input, 'harga')),
                    (int)($input['menu_id'] ?? 0),
                ]);
                $msg = 'Menu diperbarui (invoice lama tetap memakai harga saat transaksi)';
                break;

            case 'delete_menu':
                $pdo->prepare("DELETE FROM menu WHERE menu_id = ?")->execute([(int)($input['menu_id'] ?? 0)]);
                $msg = 'Menu dihapus';
                break;

            // ----- supply & opname -----
            case 'add_supply':
                $qty = num($input, 'quantity');
                if ($qty <= 0) throw new ApiError('Quantity supply harus lebih dari 0');
                $bahanId = (int)($input['bahan_id'] ?? 0);
                require_row($pdo, "SELECT 1 FROM bahan WHERE bahan_id = ?", [$bahanId], 'Bahan tidak ditemukan');
                $pdo->prepare("INSERT INTO supply (supplier_id, bahan_id, quantity) VALUES (?, ?, ?)")
                    ->execute([(int)($input['supplier_id'] ?? 0), $bahanId, $qty]);
                $pdo->prepare("UPDATE bahan SET quantity = quantity + ? WHERE bahan_id = ?")->execute([$qty, $bahanId]);
                $msg = 'Supply tercatat & stok bahan bertambah';
                break;

            case 'add_opname':
                $bahanId = (int)($input['bahan_id'] ?? 0);
                $akhir   = num($input, 'stok_akhir', -1);
                if ($akhir < 0) throw new ApiError('Stok akhir tidak boleh kosong atau negatif');
                $st = $pdo->prepare("SELECT quantity FROM bahan WHERE bahan_id = ? FOR UPDATE");
                $st->execute([$bahanId]);
                $awal = $st->fetchColumn();
                if ($awal === false) throw new ApiError('Bahan tidak ditemukan', 404);
                $pdo->prepare("INSERT INTO opname (bahan_id, stok_awal, stok_akhir, quantity) VALUES (?, ?, ?, ?)")
                    ->execute([$bahanId, $awal, $akhir, $akhir - (float)$awal]);
                $pdo->prepare("UPDATE bahan SET quantity = ? WHERE bahan_id = ?")->execute([$akhir, $bahanId]);
                $msg = 'Opname tercatat & stok bahan diperbarui';
                break;

            // ----- invoice -----
            case 'create_invoice':
                $items = normalize_items($input['items'] ?? []);
                $pdo->exec("INSERT INTO invoice (quantity, harga_total) VALUES (0, 0)");
                $invoiceId = (int)$pdo->lastInsertId();
                insert_sub($pdo, 'sub_invoice', 'invoice_id', $invoiceId, $items);
                recalc_invoice($pdo, $invoiceId);
                apply_stock($pdo, $items, -1);
                $msg = "Invoice #$invoiceId berhasil dibuat & stok terpotong";
                break;

            case 'update_invoice':
                $invoiceId = (int)($input['invoice_id'] ?? 0);
                require_row($pdo, "SELECT 1 FROM invoice WHERE invoice_id = ?", [$invoiceId], 'Invoice tidak ditemukan');
                $items = normalize_items($input['items'] ?? []);
                apply_stock($pdo, invoice_items($pdo, $invoiceId), +1);
                $pdo->prepare("DELETE FROM sub_invoice WHERE invoice_id = ?")->execute([$invoiceId]);
                insert_sub($pdo, 'sub_invoice', 'invoice_id', $invoiceId, $items);
                recalc_invoice($pdo, $invoiceId);
                apply_stock($pdo, $items, -1);
                $msg = "Invoice #$invoiceId diperbarui";
                break;

            case 'delete_invoice':
                $invoiceId = (int)($input['invoice_id'] ?? 0);
                apply_stock($pdo, invoice_items($pdo, $invoiceId), +1);
                $pdo->prepare("DELETE FROM invoice WHERE invoice_id = ?")->execute([$invoiceId]);
                $msg = "Invoice #$invoiceId dihapus & stok dikembalikan";
                break;

            case 'add_payment':
                $invoiceId = (int)($input['invoice_id'] ?? 0);
                $st = $pdo->prepare("SELECT harga_total FROM invoice WHERE invoice_id = ? FOR UPDATE");
                $st->execute([$invoiceId]);
                $harga = $st->fetchColumn();
                if ($harga === false) throw new ApiError('Invoice tidak ditemukan', 404);

                $st = $pdo->prepare("SELECT 1 FROM payment WHERE invoice_id = ?");
                $st->execute([$invoiceId]);
                if ($st->fetchColumn() !== false) throw new ApiError('Invoice ini sudah dibayar');

                $total = num($input, 'total', (float)$harga);
                if ($total <= 0) throw new ApiError('Total bayar harus lebih dari 0');
                $pdo->prepare("INSERT INTO payment (invoice_id, metode, total) VALUES (?, ?, ?)")
                    ->execute([$invoiceId, trim((string)($input['metode'] ?? 'Cash')) ?: 'Cash', $total]);
                $msg = 'Pembayaran berhasil dicatat';
                break;

            // ----- PO -----
            case 'create_po':
                $items = normalize_items($input['items'] ?? []);
                $pdo->prepare("INSERT INTO sistem_po (tanggal_order, tanggal_pengambilan, quantity, no_telepon) VALUES (?, ?, 0, ?)")->execute([
                    $input['tanggal_order'] ?? date('Y-m-d'),
                    $input['tanggal_pengambilan'] ?? date('Y-m-d'),
                    req_text($input, 'no_telepon', 'Customer'),
                ]);
                $poId = (int)$pdo->lastInsertId();
                insert_sub($pdo, 'sub_po', 'po_id', $poId, $items);
                recalc_po($pdo, $poId);
                $msg = "PO #$poId berhasil dibuat";
                break;

            case 'update_po':
                $poId = (int)($input['po_id'] ?? 0);
                require_row($pdo, "SELECT 1 FROM sistem_po WHERE po_id = ?", [$poId], 'PO tidak ditemukan');
                $items = normalize_items($input['items'] ?? []);
                $pdo->prepare("DELETE FROM sub_po WHERE po_id = ?")->execute([$poId]);
                insert_sub($pdo, 'sub_po', 'po_id', $poId, $items);
                recalc_po($pdo, $poId);
                $msg = "PO #$poId diperbarui";
                break;

            case 'delete_po':
                $pdo->prepare("DELETE FROM sistem_po WHERE po_id = ?")->execute([(int)($input['po_id'] ?? 0)]);
                $msg = 'PO dihapus';
                break;

            default:
                throw new ApiError('Action POST tidak dikenal');
        }

        $pdo->commit();
        respond(['ok' => true, 'message' => $msg]);
    }

    throw new ApiError('Method tidak didukung', 405);

} catch (ApiError $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    respond(['ok' => false, 'message' => $e->getMessage()], $e->getCode() ?: 400);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    $driverCode = (int)($e->errorInfo[1] ?? 0);
    $msg = $e->getMessage();
    if ($driverCode === 1451) {
        $msg = 'Data ini masih dipakai di data lain (mis. invoice/PO/supply), jadi tidak bisa dihapus.';
    } elseif ($driverCode === 1452) {
        $msg = 'Data referensi tidak ditemukan (customer/supplier/bahan/menu yang dipilih tidak valid).';
    } elseif ($driverCode === 1062) {
        $msg = 'Data sudah ada (duplikat), misalnya no. telepon customer yang sama atau invoice sudah dibayar.';
    }
    respond(['ok' => false, 'message' => $msg], 400);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    respond(['ok' => false, 'message' => 'Terjadi kesalahan server: ' . $e->getMessage()], 500);
}
