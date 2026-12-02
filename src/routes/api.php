<?php
declare(strict_types=1);

function handle_api_routes(string $method, string $path): void {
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
}
