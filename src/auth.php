<?php
declare(strict_types=1);

function load_admin_password(): string {
    $envPath = ROOT_DIR . DIRECTORY_SEPARATOR . '.env';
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

    $configPath = ROOT_DIR . DIRECTORY_SEPARATOR . 'config.php';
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

function current_teacher(): ?array {
    admin_session_start();
    $teacherId = $_SESSION['teacher_id'] ?? null;
    $sessionVersion = $_SESSION['teacher_session_version'] ?? null;
    if (!is_int($teacherId) && !ctype_digit((string) $teacherId)) {
        return null;
    }
    $teacherId = (int) $teacherId;
    $sessionVersion = (int) $sessionVersion;

    $stmt = db()->prepare('SELECT id, name, is_active, session_version, created_at, last_login_at FROM teachers WHERE id = ? LIMIT 1');
    $stmt->execute([$teacherId]);
    $teacher = $stmt->fetch();

    if (!$teacher || (int) $teacher['is_active'] !== 1 || (int) $teacher['session_version'] !== $sessionVersion) {
        unset($_SESSION['teacher_id'], $_SESSION['teacher_session_version']);
        return null;
    }

    return [
        'id' => (int) $teacher['id'],
        'name' => $teacher['name'],
        'is_active' => (int) $teacher['is_active'],
        'session_version' => (int) $teacher['session_version'],
    ];
}

function is_teacher_authenticated(): bool {
    return current_teacher() !== null;
}

function require_teacher(): array {
    $teacher = current_teacher();
    if ($teacher === null) {
        json_response(['success' => false, 'error' => 'unauthorized'], 401);
    }
    return $teacher;
}
