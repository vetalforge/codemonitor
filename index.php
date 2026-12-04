<?php
declare(strict_types=1);

const ROOT_DIR = __DIR__;

if (PHP_SAPI === 'cli-server') {
    // Serve static assets directly when using PHP's built-in server.
    $requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $assetPath = realpath(__DIR__ . str_replace('/', DIRECTORY_SEPARATOR, $requestPath));
    if ($assetPath !== false && is_file($assetPath) && str_starts_with($assetPath, __DIR__ . DIRECTORY_SEPARATOR . 'assets')) {
        return false;
    }
}

require_once __DIR__ . '/src/http.php';
require_once __DIR__ . '/src/db.php';
require_once __DIR__ . '/src/storage.php';
require_once __DIR__ . '/src/auth.php';
require_once __DIR__ . '/src/view.php';
require_once __DIR__ . '/src/routes/pages.php';
require_once __DIR__ . '/src/routes/api.php';

$path   = app_path();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

handle_page_routes($method, $path);
handle_api_routes($method, $path);

http_response_code(404);
echo 'Not found';
