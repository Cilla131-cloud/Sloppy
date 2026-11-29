<?php
header('Content-Type: application/json; charset=utf-8');

$host    = getenv('DB_HOST') ?: 'localhost';
$port    = getenv('DB_PORT') ?: '3306';
$db      = getenv('DB_NAME') ?: 'sloppy';
$user    = getenv('DB_USER') ?: 'root';
$pass    = getenv('DB_PASS') ?: '';
$charset = 'utf8mb4';

$dsn = "mysql:host=$host;port=$port;dbname=$db;charset=$charset";
$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

try {
    $pdo = new PDO($dsn, $user, $pass, $options);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'message' => 'Koneksi database gagal: ' . $e->getMessage()]);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$input  = json_decode(file_get_contents('php://input'), true) ?? [];

function respond($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

try {
    if ($method === 'GET') {
        switch ($action) {
            case 'bootstrap':
                respond([
                    'ok' => true,
                    'customers' => $pdo->query("SELECT * FROM customer ORDER BY nama_customer")->fetchAll(),
                    'suppliers' => $pdo->query("SELECT * FROM supplier ORDER BY nama_supplier")->fetchAll(),
                    'bahan'     => $pdo->query("SELECT * FROM bahan ORDER BY nama_bahan")->fetchAll(),
                    'menu'      => $pdo->query("SELECT * FROM menu ORDER BY nama_menu")->fetchAll(),
                    'invoices'  => $pdo->query("SELECT * FROM invoice ORDER BY invoice_ID DESC")->fetchAll(),
                    'payments'  => $pdo->query("SELECT * FROM payment ORDER BY payment_ID DESC")->fetchAll(),
                    'opname'    => $pdo->query("SELECT * FROM opname ORDER BY opname_ID DESC")->fetchAll(),
                    'pos'       => $pdo->query("
                        SELECT p.*, c.nama_customer
                        FROM sistem_PO p
                        JOIN customer c ON c.no_telepon = p.no_telepon
                        ORDER BY p.PO_ID DESC
                    ")->fetchAll(),
                    'supplies'  => $pdo->query("
                        SELECT s.*, sp.nama_supplier, b.nama_bahan, b.satuan
                        FROM supply s
                        JOIN supplier sp ON sp.supplier_id = s.supplier_id
                        JOIN bahan b ON b.bahan_id = s.bahan_id
                        ORDER BY s.tanggal DESC
                    ")->fetchAll(),
                ]);

            case 'invoice_detail':
                $invId = (int)($_GET['invoice_id'] ?? 0);
                $stmt = $pdo->prepare("
                    SELECT si.*, m.nama_menu, m.harga
                    FROM sub_invoice si
                    JOIN menu m ON m.menu_id = si.menu_id
                    WHERE si.invoice_ID = ?
                ");
                $stmt->execute([$invId]);
                respond(['ok' => true, 'items' => $stmt->fetchAll()]);

            case 'po_detail':
                $poId = (int)($_GET['po_id'] ?? 0);
                $stmt = $pdo->prepare("
                    SELECT sp.*, m.nama_menu, m.harga
                    FROM sub_po sp
                    JOIN menu m ON m.menu_id = sp.menu_id
                    WHERE sp.PO_ID = ?
                ");
                $stmt->execute([$poId]);
                respond(['ok' => true, 'items' => $stmt->fetchAll()]);

            default:
                respond(['ok' => false, 'message' => 'Action GET tidak dikenal'], 400);
        }
    }

    if ($method === 'POST') {
        switch ($action) {
            case 'add_customer':
                $stmt = $pdo->prepare("INSERT INTO customer (no_telepon, nama_customer, alamat) VALUES (?, ?, ?)");
                $stmt->execute([
                    trim($input['no_telepon'] ?? ''),
                    trim($input['nama_customer'] ?? ''),
                    trim($input['alamat'] ?? '') ?: null,
                ]);
                respond(['ok' => true, 'message' => 'Customer tersimpan']);

            case 'add_supplier':
                $stmt = $pdo->prepare("INSERT INTO supplier (nama_supplier, alamat, no_telepon) VALUES (?, ?, ?)");
                $stmt->execute([
                    trim($input['nama_supplier'] ?? ''),
                    trim($input['alamat'] ?? '') ?: null,
                    trim($input['no_telepon'] ?? ''),
                ]);
                respond(['ok' => true, 'message' => 'Supplier tersimpan']);

            case 'add_bahan':
                $stmt = $pdo->prepare("INSERT INTO bahan (nama_bahan, satuan, quantity) VALUES (?, ?, ?)");
                $stmt->execute([
                    trim($input['nama_bahan'] ?? ''),
                    trim($input['satuan'] ?? ''),
                    (float)($input['quantity'] ?? 0),
                ]);
                respond(['ok' => true, 'message' => 'Bahan tersimpan']);

            case 'add_menu':
                $pdo->beginTransaction();
                $stmt = $pdo->prepare("INSERT INTO menu (nama_menu, harga) VALUES (?, ?)");
                $stmt->execute([
                    trim($input['nama_menu'] ?? ''),
                    (float)($input['harga'] ?? 0),
                ]);
                $menuId = (int)$pdo->lastInsertId();

                $bahanId = (int)($input['bahan_id'] ?? 0);
                $qtyBahan = (float)($input['qty_bahan'] ?? 0);
                if ($bahanId > 0 && $qtyBahan > 0) {
                    $bStmt = $pdo->prepare("SELECT satuan FROM bahan WHERE bahan_id = ?");
                    $bStmt->execute([$bahanId]);
                    $satuan = $bStmt->fetchColumn();
                    if ($satuan) {
                        $mbStmt = $pdo->prepare("INSERT INTO menu_bahan (menu_id, bahan_id, quantity, satuan) VALUES (?, ?, ?, ?)");
                        $mbStmt->execute([$menuId, $bahanId, $qtyBahan, $satuan]);
                    }
                }
                $pdo->commit();
                respond(['ok' => true, 'message' => 'Menu tersimpan']);

            case 'add_supply':
                $stmt = $pdo->prepare("INSERT INTO supply (supplier_id, bahan_id, quantity) VALUES (?, ?, ?)");
                $stmt->execute([
                    (int)($input['supplier_id'] ?? 0),
                    (int)($input['bahan_id'] ?? 0),
                    (float)($input['quantity'] ?? 0),
                ]);
                respond(['ok' => true, 'message' => 'Supply tercatat & stok bahan bertambah otomatis']);

            case 'add_opname':
                $stmt = $pdo->prepare("INSERT INTO opname (stok_akhir, bahan_id) VALUES (?, ?)");
                $stmt->execute([
                    (float)($input['stok_akhir'] ?? 0),
                    (int)($input['bahan_id'] ?? 0),
                ]);
                respond(['ok' => true, 'message' => 'Opname tercatat & stok bahan diperbarui otomatis']);

            case 'create_invoice':
                $items = $input['items'] ?? [];
                if (empty($items)) {
                    respond(['ok' => false, 'message' => 'Pilih minimal 1 menu untuk invoice'], 400);
                }
                $pdo->beginTransaction();
                $pdo->exec("INSERT INTO invoice () VALUES ()");
                $invoiceId = (int)$pdo->lastInsertId();

                $subStmt = $pdo->prepare("INSERT INTO sub_invoice (invoice_ID, menu_id, quantity) VALUES (?, ?, ?)");
                foreach ($items as $item) {
                    $subStmt->execute([
                        $invoiceId,
                        (int)$item['menu_id'],
                        (int)$item['quantity'],
                    ]);
                }
                $pdo->commit();
                respond(['ok' => true, 'message' => "Invoice #$invoiceId berhasil dibuat"]);

            case 'delete_sub_invoice':
                $stmt = $pdo->prepare("DELETE FROM sub_invoice WHERE invoice_ID = ? AND menu_id = ?");
                $stmt->execute([
                    (int)($input['invoice_id'] ?? 0),
                    (int)($input['menu_id'] ?? 0),
                ]);
                respond(['ok' => true, 'message' => 'Item dihapus & stok/invoice dikembalikan otomatis']);

            case 'add_payment':
                $invoiceId = (int)($input['invoice_ID'] ?? 0);
                $invStmt = $pdo->prepare("SELECT harga_total FROM invoice WHERE invoice_ID = ?");
                $invStmt->execute([$invoiceId]);
                $inv = $invStmt->fetch();
                if (!$inv) {
                    respond(['ok' => false, 'message' => 'Invoice tidak ditemukan'], 404);
                }

                $total = isset($input['total']) && $input['total'] !== ''
                    ? (float)$input['total']
                    : (float)$inv['harga_total'];

                $stmt = $pdo->prepare("INSERT INTO payment (metode, total, invoice_ID) VALUES (?, ?, ?)");
                $stmt->execute([
                    trim($input['metode'] ?? 'Cash'),
                    $total,
                    $invoiceId,
                ]);
                respond(['ok' => true, 'message' => 'Pembayaran berhasil dicatat']);

            case 'create_po':
                $items = $input['items'] ?? [];
                if (empty($items)) {
                    respond(['ok' => false, 'message' => 'Pilih minimal 1 menu untuk PO'], 400);
                }
                $totalQty = array_sum(array_map(fn($i) => (int)$i['quantity'], $items));

                $pdo->beginTransaction();
                $stmt = $pdo->prepare("
                    INSERT INTO sistem_PO (tanggal_order, tanggal_pengambilan, quantity, no_telepon)
                    VALUES (?, ?, ?, ?)
                ");
                $stmt->execute([
                    $input['tanggal_order'] ?? date('Y-m-d'),
                    $input['tanggal_pengambilan'] ?? date('Y-m-d'),
                    $totalQty,
                    trim($input['no_telepon'] ?? ''),
                ]);
                $poId = (int)$pdo->lastInsertId();

                $subStmt = $pdo->prepare("INSERT INTO sub_po (menu_ID, PO_ID, quantity) VALUES (?, ?, ?)");
                foreach ($items as $item) {
                    $subStmt->execute([
                        (int)$item['menu_id'],
                        $poId,
                        (int)$item['quantity'],
                    ]);
                }
                $pdo->commit();
                respond(['ok' => true, 'message' => "PO #$poId berhasil dibuat"]);

            default:
                respond(['ok' => false, 'message' => 'Action POST tidak dikenal'], 400);
        }
    }

    respond(['ok' => false, 'message' => 'Method tidak didukung'], 405);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    $msg = $e->getMessage();
    if ($e->getCode() === '23000' && str_contains($msg, 'uq_invoice_id')) {
        $msg = 'Invoice ini sudah memiliki pembayaran (unique constraint).';
    }
    respond(['ok' => false, 'message' => $msg], 400);
}
