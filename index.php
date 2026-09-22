<?php
declare(strict_types=1);

const STUDENTS = [
    '01', '02', '03', '04',
    '05', '06', '07', '08',
    '09', '10', '11', '12',
    '13', '14', '15', '16',
];
const ONLINE_TIMEOUT_SECONDS = 15;
const MAX_CODE_BYTES = 200000;

if (PHP_SAPI === 'cli-server') {
    $requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $assetPath = realpath(__DIR__ . str_replace('/', DIRECTORY_SEPARATOR, $requestPath));
    if ($assetPath !== false && is_file($assetPath) && str_starts_with($assetPath, __DIR__ . DIRECTORY_SEPARATOR . 'assets')) {
        return false;
    }
}

function app_path(): string
{
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $base = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    $base = $base === '/' ? '' : rtrim($base, '/');

    if ($base !== '' && str_starts_with($path, $base)) {
        $path = substr($path, strlen($base)) ?: '/';
    }

    return '/' . ltrim($path, '/');
}

function storage_dir(): string
{
    return __DIR__ . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'students';
}

function is_student_id(mixed $id): bool
{
    return is_string($id) && in_array($id, STUDENTS, true);
}

function student_file(string $id): string
{
    return storage_dir() . DIRECTORY_SEPARATOR . $id . '.json';
}

function ensure_storage(): void
{
    $dir = storage_dir();
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
}

function default_student(): array
{
    return [
        'code' => '',
        'last_seen' => 0,
    ];
}

function read_student(string $id): array
{
    ensure_storage();
    $handle = fopen(student_file($id), 'c+b');
    if ($handle === false) {
        return default_student();
    }

    flock($handle, LOCK_SH);
    rewind($handle);
    $raw = stream_get_contents($handle);
    flock($handle, LOCK_UN);
    fclose($handle);

    $data = $raw === false || trim($raw) === '' ? [] : json_decode($raw, true);
    if (!is_array($data)) {
        $data = [];
    }

    return [
        'code' => is_string($data['code'] ?? null) ? $data['code'] : '',
        'last_seen' => is_int($data['last_seen'] ?? null) ? $data['last_seen'] : 0,
    ];
}

function update_student(string $id, callable $mutate): array
{
    ensure_storage();
    $handle = fopen(student_file($id), 'c+b');
    if ($handle === false) {
        json_response(['success' => false, 'error' => 'storage_unavailable'], 500);
    }

    flock($handle, LOCK_EX);
    rewind($handle);
    $raw = stream_get_contents($handle);
    $data = $raw === false || trim($raw) === '' ? [] : json_decode($raw, true);
    if (!is_array($data)) {
        $data = [];
    }

    $data = array_merge(default_student(), $data);
    $data = $mutate($data);

    rewind($handle);
    ftruncate($handle, 0);
    fwrite($handle, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    fflush($handle);
    flock($handle, LOCK_UN);
    fclose($handle);

    return $data;
}

function request_json(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw === false ? '' : $raw, true);
    return is_array($data) ? $data : [];
}

function json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function render_page(string $title, string $mode, ?string $studentId = null): never
{
    ?><!doctype html>
<html lang="uk">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= htmlspecialchars($title, ENT_QUOTES, 'UTF-8') ?></title>
    <link rel="stylesheet" href="<?= htmlspecialchars(asset_url('/assets/app.css'), ENT_QUOTES, 'UTF-8') ?>">
</head>
<body>
    <div id="root"></div>
    <script>
        window.APP_MODE = <?= json_encode($mode) ?>;
        window.STUDENT_ID = <?= json_encode($studentId) ?>;
        window.APP_BASE = <?= json_encode(base_url()) ?>;
    </script>
    <script type="module" src="<?= htmlspecialchars(asset_url('/assets/app.js'), ENT_QUOTES, 'UTF-8') ?>"></script>
</body>
</html><?php
    exit;
}

function base_url(): string
{
    $base = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    return $base === '/' ? '' : rtrim($base, '/');
}

function asset_url(string $path): string
{
    return base_url() . $path;
}

$path = app_path();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && ($path === '/' || $path === '')) {
    header('Location: ' . asset_url('/admin'));
    exit;
}

if ($method === 'GET' && $path === '/admin') {
    render_page('Code Monitor — Admin', 'admin');
}

if ($method === 'GET' && preg_match('#^/student/(\d{2})$#', $path, $matches)) {
    $studentId = $matches[1];
    if (!is_student_id($studentId)) {
        http_response_code(404);
        echo 'Unknown student';
        exit;
    }
    render_page('Python Editor — Student ' . $studentId, 'student', $studentId);
}

if ($method === 'POST' && $path === '/api/code') {
    $data = request_json();
    $studentId = $data['student_id'] ?? null;
    $code = $data['code'] ?? null;

    if (!is_student_id($studentId) || !is_string($code)) {
        json_response(['success' => false, 'error' => 'invalid_request'], 400);
    }
    if (strlen($code) > MAX_CODE_BYTES) {
        json_response(['success' => false, 'error' => 'code_too_large'], 413);
    }

    update_student($studentId, static function (array $student) use ($code): array {
        $student['code'] = $code;
        $student['last_seen'] = time();
        return $student;
    });

    json_response(['success' => true]);
}

if ($method === 'POST' && $path === '/api/heartbeat') {
    $data = request_json();
    $studentId = $data['student_id'] ?? null;

    if (!is_student_id($studentId)) {
        json_response(['success' => false, 'error' => 'invalid_request'], 400);
    }

    update_student($studentId, static function (array $student): array {
        $student['last_seen'] = time();
        return $student;
    });

    json_response(['success' => true]);
}

if ($method === 'GET' && $path === '/api/session') {
    $now = time();
    $students = [];

    foreach (STUDENTS as $id) {
        $student = read_student($id);
        $students[$id] = [
            'code' => $student['code'],
            'online' => $student['last_seen'] > 0 && ($now - $student['last_seen']) <= ONLINE_TIMEOUT_SECONDS,
            'last_seen' => $student['last_seen'],
        ];
    }

    json_response(['students' => $students, 'now' => $now]);
}

http_response_code(404);
echo 'Not found';
