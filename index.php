<?php
declare(strict_types=1);

// --- Configuration -------------------------------------------------------
const STUDENTS = [
    '01', '02', '03', '04',
    '05', '06', '07', '08',
    '09', '10', '11', '12',
    '13', '14', '15', '16',
];
const ONLINE_TIMEOUT_SECONDS = 15;
const MAX_CODE_BYTES = 200000;

// --- Helper utilities ----------------------------------------------------
if (PHP_SAPI === 'cli-server') {
    // Serve static assets directly when using PHP's built-in server.
    $requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $assetPath = realpath(__DIR__ . str_replace('/', DIRECTORY_SEPARATOR, $requestPath));
    if ($assetPath !== false && is_file($assetPath) && str_starts_with($assetPath, __DIR__ . DIRECTORY_SEPARATOR . 'assets')) {
        return false;
    }
}

function app_path(): string {
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $base = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    $base = $base === '/' ? '' : rtrim($base, '/');

    if ($base !== '' && str_starts_with($path, $base)) {
        $path = substr($path, strlen($base)) ?: '/';
    }
    return '/' . ltrim($path, '/');
}

function storage_dir(): string {
    return __DIR__ . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'students';
}

function is_student_id(mixed $id): bool {
    return is_string($id) && in_array($id, STUDENTS, true);
}

function student_hash(string $name): string {
    return hash('sha256', trim($name));
}

function student_file(string $identifier, bool $byName = false): string {
    if ($byName) {
        return storage_dir() . DIRECTORY_SEPARATOR . student_hash($identifier) . '.json';
    }
    return storage_dir() . DIRECTORY_SEPARATOR . $identifier . '.json';
}

function ensure_storage(): void {
    $dir = storage_dir();
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
}

function default_student(): array {
    return ['code' => '', 'last_seen' => 0, 'created_at' => 0, 'name' => ''];
}

function parse_student_json(string $raw): array {
    $data = trim($raw) === '' ? [] : json_decode($raw, true);
    if (!is_array($data)) {
        $data = [];
    }
    return [
        'code' => is_string($data['code'] ?? null) ? $data['code'] : '',
        'last_seen' => is_int($data['last_seen'] ?? null) ? $data['last_seen'] : 0,
        'created_at' => is_int($data['created_at'] ?? null) ? $data['created_at'] : 0,
        'name' => is_string($data['name'] ?? null) ? $data['name'] : '',
    ];
}

function read_student_file(string $filepath): ?array {
    if (!is_file($filepath)) {
        return null;
    }
    $handle = fopen($filepath, 'rb');
    if ($handle === false) {
        return null;
    }
    flock($handle, LOCK_SH);
    $raw = stream_get_contents($handle);
    flock($handle, LOCK_UN);
    fclose($handle);
    return parse_student_json($raw === false ? '' : $raw);
}

function update_student(string $identifier, callable $mutate, bool $byName = false): array {
    ensure_storage();
    $handle = fopen(student_file($identifier, $byName), 'c+b');
    if ($handle === false) {
        json_response(['success' => false, 'error' => 'storage_unavailable'], 500);
    }
    flock($handle, LOCK_EX);
    rewind($handle);
    $raw = stream_get_contents($handle);
    $data = parse_student_json($raw === false ? '' : $raw);
    if ($data['created_at'] === 0) {
        $data['created_at'] = time();
    }
    $data = $mutate($data);
    rewind($handle);
    ftruncate($handle, 0);
    fwrite($handle, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    fflush($handle);
    flock($handle, LOCK_UN);
    fclose($handle);
    return $data;
}

function request_json(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw === false ? '' : $raw, true);
    return is_array($data) ? $data : [];
}

function load_admin_password(): string {
    $envPath = __DIR__ . DIRECTORY_SEPARATOR . '.env';
    if (is_file($envPath) && is_readable($envPath)) {
        $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                continue;
            }
            $pos = strpos($trimmed, '=');
            if ($pos === false) {
                continue;
            }
            $key = trim(substr($trimmed, 0, $pos));
            if ($key !== 'ADMIN_PASSWORD') {
                continue;
            }
            $val = trim(substr($trimmed, $pos + 1));
            if (strlen($val) >= 2 && (($val[0] === '"' && $val[-1] === '"') || ($val[0] === "'" && $val[-1] === "'"))) {
                $val = substr($val, 1, -1);
            }
            if ($val !== '') {
                return $val;
            }
        }
    }

    $configPath = __DIR__ . DIRECTORY_SEPARATOR . 'config.php';
    if (is_file($configPath)) {
        $cfg = require $configPath;
        if (is_array($cfg) && is_string($cfg['admin_password'] ?? null)) {
            return $cfg['admin_password'];
        }
    }

    return '';
}

function admin_session_start(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $cookiePath = base_url() ?: '/';
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => $cookiePath,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function is_admin_authenticated(): bool {
    admin_session_start();
    return !empty($_SESSION['is_admin']);
}

function require_admin(): void {
    if (!is_admin_authenticated()) {
        json_response(['success' => false, 'error' => 'unauthorized'], 401);
    }
}

function json_response(array $payload, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function render_page(string $title, string $mode, ?string $studentId = null): never {
    $adminAuth = $mode === 'admin' ? is_admin_authenticated() : false;
    ?>
    <!doctype html>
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
            window.ADMIN_AUTH = <?= json_encode($adminAuth) ?>;
        </script>
        <script type="module" src="<?= htmlspecialchars(asset_url('/assets/app.js'), ENT_QUOTES, 'UTF-8') ?>"></script>
    </body>
    </html>
    <?php
    exit;
}

function base_url(): string {
    $base = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    return $base === '/' ? '' : rtrim($base, '/');
}

function asset_url(string $path): string {
    return base_url() . $path;
}

$path   = app_path();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// ----- Routing -----------------------------------------------------------
if ($method === 'GET' && ($path === '/' || $path === '')) {
    header('Location: ' . asset_url('/student/editor'));
    exit;
}

if ($method === 'GET' && $path === '/admin') {
    render_page('Code Monitor — Admin', 'admin');
}

if ($method === 'GET' && $path === '/student/editor') {
    render_page('Python Editor — Student', 'student');
}

if ($method === 'GET' && preg_match('#^/student/(\d{2})$#', $path, $m)) {
    $studentId = $m[1];
    if (!is_student_id($studentId)) {
        http_response_code(404);
        echo 'Unknown student';
        exit;
    }
    render_page('Python Editor — Student ' . $studentId, 'student', $studentId);
}

// ----- API --------------------------------------------------------------
if ($method === 'POST' && $path === '/api/code') {
    $data = request_json();
    $name = $data['student_name'] ?? null;
    $code = $data['code'] ?? null;
    if (!is_string($name) || trim($name) === '' || !is_string($code)) {
        json_response(['success' => false, 'error' => 'invalid_request'], 400);
    }
    if (strlen($code) > MAX_CODE_BYTES) {
        json_response(['success' => false, 'error' => 'code_too_large'], 413);
    }
    $name = trim($name);
    $byName = !is_student_id($name);
    update_student($name, static function (array $s) use ($code, $name) {
        $s['code']      = $code;
        $s['last_seen'] = time();
        $s['name']      = $name;
        return $s;
    }, $byName);
    json_response(['success' => true]);
}

if ($method === 'POST' && $path === '/api/heartbeat') {
    $data = request_json();
    $name = $data['student_name'] ?? null;
    $create = !empty($data['create']);
    if (!is_string($name) || trim($name) === '') {
        json_response(['success' => false, 'error' => 'invalid_request'], 400);
    }
    $name = trim($name);
    $byName = !is_student_id($name);
    $filepath = student_file($name, $byName);

    // If admin deleted this student's file and this isn't an initial registration,
    // signal the client to reset its local session instead of recreating the file.
    if (!$create && !is_file($filepath)) {
        json_response(['success' => true, 'reset' => true]);
    }

    update_student($name, static function (array $s) use ($name) {
        $s['last_seen'] = time();
        $s['name']      = $name;
        return $s;
    }, $byName);
    json_response(['success' => true, 'reset' => false]);
}

if ($method === 'POST' && $path === '/api/admin/login') {
    $data = request_json();
    $password = $data['password'] ?? null;
    $expected = load_admin_password();
    if (!is_string($password) || $expected === '' || !hash_equals($expected, $password)) {
        json_response(['success' => false, 'error' => 'invalid_password'], 403);
    }
    admin_session_start();
    session_regenerate_id(true);
    $_SESSION['is_admin'] = true;
    json_response(['success' => true]);
}

if ($method === 'POST' && $path === '/api/admin/logout') {
    admin_session_start();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            time() - 42000,
            $params['path'],
            $params['domain'],
            $params['secure'],
            $params['httponly']
        );
    }
    session_destroy();
    json_response(['success' => true]);
}

if ($method === 'GET' && $path === '/api/student') {
    $name = $_GET['student_name'] ?? null;
    if (!is_string($name) || trim($name) === '') {
        json_response(['success' => false, 'error' => 'invalid_request'], 400);
    }
    $name = trim($name);
    $byName = !is_student_id($name);
    $student = read_student_file(student_file($name, $byName));
    if ($student === null) {
        json_response(['exists' => false, 'code' => '']);
    }
    json_response(['exists' => true, 'code' => $student['code']]);
}

if ($method === 'POST' && $path === '/api/reset') {
    require_admin();
    $data = request_json();
    $id = $data['id'] ?? null;
    $name = $data['student_name'] ?? null;

    if (is_string($id) && preg_match('/^[a-zA-Z0-9_-]+$/', $id)) {
        $filepath = storage_dir() . DIRECTORY_SEPARATOR . $id . '.json';
        if (is_file($filepath)) {
            unlink($filepath);
        }
        json_response(['success' => true]);
    }

    if (is_string($name) && trim($name) !== '') {
        $name = trim($name);
        $byName = !is_student_id($name);
        $filepath = student_file($name, $byName);
        if (is_file($filepath)) {
            unlink($filepath);
        }
        json_response(['success' => true]);
    }

    json_response(['success' => false, 'error' => 'invalid_request'], 400);
}

if ($method === 'GET' && $path === '/api/session') {
    require_admin();
    $now = time();
    $students = [];
    $dir = storage_dir();
    if (is_dir($dir)) {
        foreach (glob($dir . DIRECTORY_SEPARATOR . '*.json') ?: [] as $file) {
            $basename = pathinfo($file, PATHINFO_FILENAME);
            $student = read_student_file($file);
            if ($student === null) {
                continue;
            }
            $students[$basename] = [
                'code' => $student['code'],
                'online' => $student['last_seen'] > 0 && ($now - $student['last_seen']) <= ONLINE_TIMEOUT_SECONDS,
                'last_seen' => $student['last_seen'],
                'created_at' => $student['created_at'] ?: filemtime($file),
                'name' => $student['name'] !== '' ? $student['name'] : $basename,
            ];
        }
    }
    json_response(['students' => $students, 'now' => $now]);
}

http_response_code(404);
echo 'Not found';
