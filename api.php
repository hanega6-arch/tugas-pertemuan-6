<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function respond(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) {
    respond(503, ['ok' => false, 'message' => 'Konfigurasi database belum tersedia. Salin config.sample.php menjadi config.php.']);
}
require $configFile;

try {
    $pdo = new PDO(
        'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
        DB_USER,
        DB_PASS,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
    );
} catch (Throwable $e) {
    respond(503, ['ok' => false, 'message' => 'Koneksi database gagal. Periksa config.php dan pastikan schema.sql sudah dijalankan.']);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'GET') {
    try {
        $row = $pdo->query('SELECT payload, updated_at FROM project_state WHERE id = 1')->fetch();
        $state = $row ? json_decode($row['payload'], true) : null;
        if ($row && !is_array($state)) respond(500, ['ok' => false, 'message' => 'Data proyek di database tidak valid.']);
        respond(200, ['ok' => true, 'state' => $state, 'updated_at' => $row['updated_at'] ?? null]);
    } catch (Throwable $e) {
        respond(500, ['ok' => false, 'message' => 'Gagal membaca data proyek. Pastikan schema.sql sudah dijalankan.']);
    }
}

if ($method === 'POST') {
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > 2_000_000) respond(413, ['ok' => false, 'message' => 'Ukuran data tidak valid atau terlalu besar.']);
    $data = json_decode($raw, true);
    if (!is_array($data) || !isset($data['tasks']) || !is_array($data['tasks'])) {
        respond(422, ['ok' => false, 'message' => 'Format data proyek tidak valid.']);
    }
    if (count($data['tasks']) > 5000) respond(422, ['ok' => false, 'message' => 'Jumlah tugas melebihi batas.']);
    $clean = [
        'projectName' => mb_substr(trim((string)($data['projectName'] ?? 'Proyek Sistem Informasi')), 0, 150),
        'projectStart' => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($data['projectStart'] ?? '')) ? $data['projectStart'] : date('Y-m-d'),
        'tasks' => array_values($data['tasks'])
    ];
    try {
        $stmt = $pdo->prepare('INSERT INTO project_state (id, payload) VALUES (1, :payload) ON DUPLICATE KEY UPDATE payload = VALUES(payload)');
        $stmt->execute(['payload' => json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        respond(200, ['ok' => true, 'message' => 'Data proyek berhasil disimpan.', 'updated_at' => date('c')]);
    } catch (Throwable $e) {
        respond(500, ['ok' => false, 'message' => 'Gagal menyimpan data proyek ke database.']);
    }
}

header('Allow: GET, POST');
respond(405, ['ok' => false, 'message' => 'Metode tidak diizinkan.']);
