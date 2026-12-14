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

function app_path(): string {
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $base = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    $base = $base === '/' ? '' : rtrim($base, '/');

    if ($base !== '' && str_starts_with($path, $base)) {
        $path = substr($path, strlen($base)) ?: '/';
    }
    return '/' . ltrim($path, '/');
}

function base_url(): string {
    $base = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
    return $base === '/' ? '' : rtrim($base, '/');
}

function asset_url(string $path): string {
    $url = base_url() . $path;
    if (str_starts_with($path, '/assets/')) {
        $filePath = dirname(__DIR__) . str_replace('/', DIRECTORY_SEPARATOR, $path);
        if (is_file($filePath)) {
            $mtime = filemtime($filePath);
            if ($mtime !== false) {
                $url .= (str_contains($url, '?') ? '&' : '?') . 'v=' . $mtime;
            }
        }
    }
    return $url;
}

function asset_import_map(): array {
    $assetsDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'assets';
    if (!is_dir($assetsDir)) {
        return ['imports' => new stdClass()];
    }

    $imports = [];
    $base = base_url();
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($assetsDir, FilesystemIterator::SKIP_DOTS)
    );
    foreach ($it as $file) {
        if (!$file->isFile() || strtolower($file->getExtension()) !== 'js') {
            continue;
        }
        $rel = substr($file->getPathname(), strlen($assetsDir));
        $rel = '/assets' . str_replace(DIRECTORY_SEPARATOR, '/', $rel);
        if ($rel === '/assets/pyodide-worker.js') {
            continue;
        }
        $imports[$base . $rel] = asset_url($rel);
    }
    ksort($imports);

    return ['imports' => $imports ?: new stdClass()];
}

function request_json(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw === false ? '' : $raw, true);
    return is_array($data) ? $data : [];
}

function json_response(array $payload, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}
