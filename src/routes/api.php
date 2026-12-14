<?php
declare(strict_types=1);

function resolve_student_token(array $data): ?string {
    $token = $data['student_token'] ?? null;
    if (is_string($token) && preg_match('/^[a-zA-Z0-9_-]{8,64}$/', $token)) {
        return $token;
    }
    $name = $data['student_name'] ?? null;
    if (is_string($name) && is_student_id($name)) {
        return 'slot_' . $name;
    }
    return null;
}

function format_student_row(array $row, int $now): array {
    $lastSeen = (int) $row['last_seen'];
    return [
        'token' => $row['token'],
        'name' => $row['name'],
        'code' => $row['code'],
        'online' => $lastSeen > 0 && ($now - $lastSeen) <= ONLINE_TIMEOUT_SECONDS,
        'last_seen' => $lastSeen,
        'created_at' => (int) $row['created_at'],
        'class_id' => $row['class_id'] !== null ? (int) $row['class_id'] : null,
        'class_name' => $row['class_name'] ?? null,
        'class_code' => $row['class_code'] ?? null,
        'teacher_id' => isset($row['teacher_id']) && $row['teacher_id'] !== null ? (int) $row['teacher_id'] : null,
        'teacher_name' => $row['teacher_name'] ?? null,
        'paste_small_count' => (int) ($row['paste_small_count'] ?? 0),
        'paste_large_count' => (int) ($row['paste_large_count'] ?? 0),
        'blur_count' => (int) ($row['blur_count'] ?? 0),
    ];
}

function can_access_student(PDO $pdo, string $token): bool {
    if (is_admin_authenticated()) {
        return true;
    }
    $teacher = current_teacher();
    if ($teacher === null) {
        return false;
    }
    $stmt = $pdo->prepare(
        'SELECT 1 FROM students s
         JOIN classes c ON c.id = s.class_id
         WHERE s.token = ? AND c.teacher_id = ?
         LIMIT 1'
    );
    $stmt->execute([$token, $teacher['id']]);
    return (bool) $stmt->fetchColumn();
}

function handle_api_routes(string $method, string $path): void {
    // --- Student API ---

    if ($method === 'POST' && $path === '/api/code') {
        $data = request_json();
        $token = resolve_student_token($data);
        $code = $data['code'] ?? null;
        if ($token === null || !is_string($code)) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }
        if (strlen($code) > MAX_CODE_BYTES) {
            json_response(['success' => false, 'error' => 'code_too_large'], 413);
        }

        $now = time();
        $pdo = db();
        $stmt = $pdo->prepare('UPDATE students SET code = ?, last_seen = ? WHERE token = ?');
        $stmt->execute([$code, $now, $token]);

        if ($stmt->rowCount() === 0 && str_starts_with($token, 'slot_')) {
            $slotName = 'Student ' . substr($token, 5);
            $ins = $pdo->prepare('INSERT INTO students (token, name, class_id, code, last_seen, created_at) VALUES (?, ?, NULL, ?, ?, ?)');
            $ins->execute([$token, $slotName, $code, $now, $now]);
        }

        json_response(['success' => true]);
    }

    if ($method === 'POST' && $path === '/api/heartbeat') {
        $data = request_json();
        $token = resolve_student_token($data);
        $rawName = $data['student_name'] ?? null;
        $create = !empty($data['create']);
        $rawClassCode = $data['class_code'] ?? null;

        if ($token === null) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $pdo = db();
        $now = time();
        $stmt = $pdo->prepare('SELECT token, name, class_id FROM students WHERE token = ? LIMIT 1');
        $stmt->execute([$token]);
        $existing = $stmt->fetch();

        if (!$create && !$existing) {
            json_response(['success' => true, 'reset' => true]);
        }

        $name = is_string($rawName) ? trim($rawName) : '';
        if ($create && $name === '') {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }
        if ($name === '' && $existing) {
            $name = $existing['name'];
        }

        if ($create) {
            $classInfo = null;
            if (is_string($rawClassCode) && trim($rawClassCode) !== '') {
                $classInfo = find_class_by_code($rawClassCode);
                if ($classInfo === null) {
                    json_response(['success' => false, 'error' => 'class_not_found'], 404);
                }
            }

            $classId = $classInfo ? (int) $classInfo['id'] : null;
            if ($existing) {
                $upd = $pdo->prepare('UPDATE students SET name = ?, class_id = COALESCE(?, class_id), last_seen = ? WHERE token = ?');
                $upd->execute([$name, $classId, $now, $token]);
            } else {
                $ins = $pdo->prepare('INSERT INTO students (token, name, class_id, code, last_seen, created_at) VALUES (?, ?, ?, ?, ?, ?)');
                $ins->execute([$token, $name, $classId, '', $now, $now]);
            }

            json_response([
                'success' => true,
                'reset' => false,
                'class_id' => $classId,
                'class_name' => $classInfo['name'] ?? null,
                'class_code' => $classInfo['code'] ?? null,
            ]);
        }

        $upd = $pdo->prepare('UPDATE students SET last_seen = ?, name = ? WHERE token = ?');
        $upd->execute([$now, $name, $token]);
        json_response(['success' => true, 'reset' => false]);
    }

    if ($method === 'GET' && $path === '/api/student') {
        $token = resolve_student_token($_GET);
        if ($token === null) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $stmt = db()->prepare(
            'SELECT s.token, s.name, s.code, s.class_id, c.name AS class_name, c.code AS class_code
             FROM students s
             LEFT JOIN classes c ON c.id = s.class_id
             WHERE s.token = ?
             LIMIT 1'
        );
        $stmt->execute([$token]);
        $row = $stmt->fetch();

        if (!$row) {
            json_response(['exists' => false, 'code' => '']);
        }

        json_response([
            'exists' => true,
            'name' => $row['name'],
            'code' => $row['code'],
            'class_id' => $row['class_id'] !== null ? (int) $row['class_id'] : null,
            'class_name' => $row['class_name'],
            'class_code' => $row['class_code'],
        ]);
    }

    if ($method === 'POST' && $path === '/api/student/class') {
        $data = request_json();
        $token = resolve_student_token($data);
        $rawClassCode = $data['class_code'] ?? '';

        if ($token === null || !is_string($rawClassCode)) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $pdo = db();
        $check = $pdo->prepare('SELECT token FROM students WHERE token = ? LIMIT 1');
        $check->execute([$token]);
        if (!$check->fetchColumn()) {
            json_response(['success' => false, 'error' => 'student_not_found'], 404);
        }

        $trimmedCode = trim($rawClassCode);
        if ($trimmedCode === '') {
            $upd = $pdo->prepare('UPDATE students SET class_id = NULL WHERE token = ?');
            $upd->execute([$token]);
            json_response([
                'success' => true,
                'class_id' => null,
                'class_name' => null,
                'class_code' => null,
            ]);
        }

        $classInfo = find_class_by_code($trimmedCode);
        if ($classInfo === null) {
            json_response(['success' => false, 'error' => 'class_not_found'], 404);
        }

        $upd = $pdo->prepare('UPDATE students SET class_id = ? WHERE token = ?');
        $upd->execute([(int) $classInfo['id'], $token]);

        json_response([
            'success' => true,
            'class_id' => (int) $classInfo['id'],
            'class_name' => $classInfo['name'],
            'class_code' => $classInfo['code'],
        ]);
    }

    if ($method === 'POST' && $path === '/api/student/event') {
        $data = request_json();
        $token = resolve_student_token($data);
        $type = $data['type'] ?? null;
        $chars = isset($data['chars']) ? max(0, (int) $data['chars']) : 0;
        $rawSnippet = is_string($data['snippet'] ?? null) ? $data['snippet'] : '';

        $allowedTypes = [
            'paste_small' => 'paste_small_count',
            'paste_large' => 'paste_large_count',
            'blur' => 'blur_count',
        ];
        if ($token === null || !is_string($type) || !isset($allowedTypes[$type])) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $snippet = function_exists('mb_substr')
            ? mb_substr($rawSnippet, 0, 2000, 'UTF-8')
            : substr($rawSnippet, 0, 2000);

        $pdo = db();
        $now = time();
        $col = $allowedTypes[$type];

        $pdo->beginTransaction();
        try {
            $upd = $pdo->prepare("UPDATE students SET {$col} = {$col} + 1, last_seen = ? WHERE token = ?");
            $upd->execute([$now, $token]);

            if ($upd->rowCount() > 0) {
                $ins = $pdo->prepare(
                    'INSERT INTO student_events (student_token, event_type, char_count, snippet, created_at)
                     VALUES (?, ?, ?, ?, ?)'
                );
                $ins->execute([$token, $type, $chars, $snippet, $now]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        json_response(['success' => true]);
    }

    if ($method === 'GET' && $path === '/api/student/events') {
        $token = $_GET['token'] ?? null;
        if (!is_string($token) || !preg_match('/^[a-zA-Z0-9_-]{2,64}$/', $token)) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $pdo = db();
        if (!is_admin_authenticated() && current_teacher() === null) {
            json_response(['success' => false, 'error' => 'unauthorized'], 401);
        }
        if (!can_access_student($pdo, $token)) {
            json_response(['success' => false, 'error' => 'forbidden'], 403);
        }

        $sStmt = $pdo->prepare(
            'SELECT paste_small_count, paste_large_count, blur_count FROM students WHERE token = ? LIMIT 1'
        );
        $sStmt->execute([$token]);
        $counts = $sStmt->fetch() ?: ['paste_small_count' => 0, 'paste_large_count' => 0, 'blur_count' => 0];

        $eStmt = $pdo->prepare(
            'SELECT id, event_type, char_count, snippet, created_at
             FROM student_events
             WHERE student_token = ?
             ORDER BY created_at DESC, id DESC
             LIMIT 100'
        );
        $eStmt->execute([$token]);

        json_response([
            'success' => true,
            'counts' => [
                'paste_small_count' => (int) $counts['paste_small_count'],
                'paste_large_count' => (int) $counts['paste_large_count'],
                'blur_count' => (int) $counts['blur_count'],
            ],
            'events' => array_map(static fn(array $r) => [
                'id' => (int) $r['id'],
                'type' => $r['event_type'],
                'chars' => (int) $r['char_count'],
                'snippet' => $r['snippet'],
                'created_at' => (int) $r['created_at'],
            ], $eStmt->fetchAll()),
        ]);
    }

    if ($method === 'POST' && $path === '/api/student/events/reset') {
        $data = request_json();
        $token = $data['token'] ?? null;
        $classId = isset($data['class_id']) ? (int) $data['class_id'] : 0;
        $pdo = db();

        if (!is_admin_authenticated() && current_teacher() === null) {
            json_response(['success' => false, 'error' => 'unauthorized'], 401);
        }

        if (is_string($token) && preg_match('/^[a-zA-Z0-9_-]{2,64}$/', $token)) {
            if (!can_access_student($pdo, $token)) {
                json_response(['success' => false, 'error' => 'forbidden'], 403);
            }
            $pdo->beginTransaction();
            $pdo->prepare('UPDATE students SET paste_small_count = 0, paste_large_count = 0, blur_count = 0 WHERE token = ?')->execute([$token]);
            $pdo->prepare('DELETE FROM student_events WHERE student_token = ?')->execute([$token]);
            $pdo->commit();
            json_response(['success' => true]);
        }

        if ($classId > 0) {
            if (!is_admin_authenticated()) {
                $teacher = current_teacher();
                $chk = $pdo->prepare('SELECT 1 FROM classes WHERE id = ? AND teacher_id = ? LIMIT 1');
                $chk->execute([$classId, $teacher['id']]);
                if (!$chk->fetchColumn()) {
                    json_response(['success' => false, 'error' => 'forbidden'], 403);
                }
            }
            $pdo->beginTransaction();
            $pdo->prepare('UPDATE students SET paste_small_count = 0, paste_large_count = 0, blur_count = 0 WHERE class_id = ?')->execute([$classId]);
            $pdo->prepare('DELETE FROM student_events WHERE student_token IN (SELECT token FROM students WHERE class_id = ?)')->execute([$classId]);
            $pdo->commit();
            json_response(['success' => true]);
        }

        json_response(['success' => false, 'error' => 'invalid_request'], 400);
    }

    // --- Shared Student Reset (Superadmin or owning Teacher) ---

    if ($method === 'POST' && $path === '/api/reset') {
        $data = request_json();
        $id = $data['id'] ?? $data['token'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-zA-Z0-9_-]{2,64}$/', $id)) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $pdo = db();
        if (is_admin_authenticated()) {
            $stmt = $pdo->prepare('DELETE FROM students WHERE token = ?');
            $stmt->execute([$id]);
            json_response(['success' => true]);
        }

        $teacher = current_teacher();
        if ($teacher !== null) {
            $stmt = $pdo->prepare(
                'DELETE FROM students
                 WHERE token = ?
                   AND class_id IN (SELECT id FROM classes WHERE teacher_id = ?)'
            );
            $stmt->execute([$id, $teacher['id']]);
            json_response(['success' => true]);
        }

        json_response(['success' => false, 'error' => 'unauthorized'], 401);
    }

    // --- Superadmin Auth & Overview ---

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
        unset($_SESSION['is_admin']);
        json_response(['success' => true]);
    }

    if ($method === 'GET' && $path === '/api/session') {
        require_admin();
        $now = time();
        $pdo = db();

        $studentRows = $pdo->query(
            'SELECT s.token, s.name, s.code, s.last_seen, s.created_at, s.class_id,
                    s.paste_small_count, s.paste_large_count, s.blur_count,
                    c.name AS class_name, c.code AS class_code,
                    t.id AS teacher_id, t.name AS teacher_name
             FROM students s
             LEFT JOIN classes c ON c.id = s.class_id
             LEFT JOIN teachers t ON t.id = c.teacher_id
             ORDER BY s.created_at DESC'
        )->fetchAll();

        $students = [];
        foreach ($studentRows as $row) {
            $students[$row['token']] = format_student_row($row, $now);
        }

        $classes = $pdo->query(
            'SELECT c.id, c.name, c.code, c.teacher_id, c.created_at,
                    t.name AS teacher_name,
                    COUNT(s.token) AS student_count
             FROM classes c
             JOIN teachers t ON t.id = c.teacher_id
             LEFT JOIN students s ON s.class_id = c.id
             GROUP BY c.id
             ORDER BY c.created_at DESC'
        )->fetchAll();

        $teachers = $pdo->query(
            'SELECT t.id, t.name, t.token_plain, t.is_active, t.created_at, t.last_login_at,
                    COUNT(DISTINCT c.id) AS class_count,
                    COUNT(DISTINCT s.token) AS student_count
             FROM teachers t
             LEFT JOIN classes c ON c.teacher_id = t.id
             LEFT JOIN students s ON s.class_id = c.id
             GROUP BY t.id
             ORDER BY t.created_at DESC'
        )->fetchAll();

        json_response([
            'students' => $students,
            'classes' => array_map(static fn(array $c) => [
                'id' => (int) $c['id'],
                'name' => $c['name'],
                'code' => $c['code'],
                'teacher_id' => (int) $c['teacher_id'],
                'teacher_name' => $c['teacher_name'],
                'student_count' => (int) $c['student_count'],
                'created_at' => (int) $c['created_at'],
            ], $classes),
            'teachers' => array_map(static fn(array $t) => [
                'id' => (int) $t['id'],
                'name' => $t['name'],
                'token' => $t['token_plain'],
                'is_active' => (int) $t['is_active'] === 1,
                'created_at' => (int) $t['created_at'],
                'last_login_at' => (int) $t['last_login_at'],
                'class_count' => (int) $t['class_count'],
                'student_count' => (int) $t['student_count'],
            ], $teachers),
            'now' => $now,
        ]);
    }

    // --- Superadmin Teacher Management ---

    if ($method === 'POST' && $path === '/api/admin/teachers') {
        require_admin();
        $data = request_json();
        $name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
        if ($name === '') {
            json_response(['success' => false, 'error' => 'invalid_name'], 400);
        }

        $tokenPlain = generate_teacher_token();
        $tokenHash = hash_teacher_token($tokenPlain);
        $now = time();

        $pdo = db();
        $stmt = $pdo->prepare(
            'INSERT INTO teachers (name, token_hash, token_plain, is_active, session_version, created_at, last_login_at)
             VALUES (?, ?, ?, 1, 1, ?, 0)'
        );
        $stmt->execute([$name, $tokenHash, $tokenPlain, $now]);

        json_response([
            'success' => true,
            'teacher' => [
                'id' => (int) $pdo->lastInsertId(),
                'name' => $name,
                'token' => $tokenPlain,
                'is_active' => true,
                'created_at' => $now,
                'last_login_at' => 0,
                'class_count' => 0,
                'student_count' => 0,
            ],
        ]);
    }

    if ($method === 'POST' && $path === '/api/admin/teachers/regenerate') {
        require_admin();
        $data = request_json();
        $id = (int) ($data['id'] ?? 0);
        if ($id <= 0) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $tokenPlain = generate_teacher_token();
        $tokenHash = hash_teacher_token($tokenPlain);
        $stmt = db()->prepare(
            'UPDATE teachers
             SET token_plain = ?, token_hash = ?, session_version = session_version + 1
             WHERE id = ?'
        );
        $stmt->execute([$tokenPlain, $tokenHash, $id]);

        json_response(['success' => true, 'token' => $tokenPlain]);
    }

    if ($method === 'POST' && $path === '/api/admin/teachers/logout') {
        require_admin();
        $data = request_json();
        $id = (int) ($data['id'] ?? 0);
        if ($id <= 0) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $stmt = db()->prepare('UPDATE teachers SET session_version = session_version + 1 WHERE id = ?');
        $stmt->execute([$id]);
        json_response(['success' => true]);
    }

    if ($method === 'POST' && $path === '/api/admin/teachers/toggle') {
        require_admin();
        $data = request_json();
        $id = (int) ($data['id'] ?? 0);
        $active = !empty($data['is_active']) ? 1 : 0;
        if ($id <= 0) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $stmt = db()->prepare(
            'UPDATE teachers
             SET is_active = ?, session_version = session_version + 1
             WHERE id = ?'
        );
        $stmt->execute([$active, $id]);
        json_response(['success' => true]);
    }

    if ($method === 'POST' && $path === '/api/admin/teachers/delete') {
        require_admin();
        $data = request_json();
        $id = (int) ($data['id'] ?? 0);
        if ($id <= 0) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $stmt = db()->prepare('DELETE FROM teachers WHERE id = ?');
        $stmt->execute([$id]);
        json_response(['success' => true]);
    }

    // --- Teacher Auth & Classes & Monitor ---

    if ($method === 'POST' && $path === '/api/teacher/login') {
        $data = request_json();
        $token = is_string($data['token'] ?? null) ? trim($data['token']) : '';
        if ($token === '') {
            json_response(['success' => false, 'error' => 'invalid_token'], 403);
        }

        $pdo = db();
        $stmt = $pdo->prepare('SELECT id, name, is_active, session_version FROM teachers WHERE token_hash = ? LIMIT 1');
        $stmt->execute([hash_teacher_token($token)]);
        $teacher = $stmt->fetch();

        if (!$teacher || (int) $teacher['is_active'] !== 1) {
            json_response(['success' => false, 'error' => 'invalid_token'], 403);
        }

        $upd = $pdo->prepare('UPDATE teachers SET last_login_at = ? WHERE id = ?');
        $upd->execute([time(), (int) $teacher['id']]);

        admin_session_start();
        session_regenerate_id(true);
        $_SESSION['teacher_id'] = (int) $teacher['id'];
        $_SESSION['teacher_session_version'] = (int) $teacher['session_version'];

        json_response([
            'success' => true,
            'teacher' => [
                'id' => (int) $teacher['id'],
                'name' => $teacher['name'],
            ],
        ]);
    }

    if ($method === 'POST' && $path === '/api/teacher/logout') {
        admin_session_start();
        unset($_SESSION['teacher_id'], $_SESSION['teacher_session_version']);
        json_response(['success' => true]);
    }

    if ($method === 'GET' && $path === '/api/teacher/session') {
        $teacher = require_teacher();
        $now = time();
        $pdo = db();

        $classStmt = $pdo->prepare(
            'SELECT c.id, c.name, c.code, c.created_at, COUNT(s.token) AS student_count
             FROM classes c
             LEFT JOIN students s ON s.class_id = c.id
             WHERE c.teacher_id = ?
             GROUP BY c.id
             ORDER BY c.created_at DESC'
        );
        $classStmt->execute([$teacher['id']]);
        $classes = $classStmt->fetchAll();

        $studentStmt = $pdo->prepare(
            'SELECT s.token, s.name, s.code, s.last_seen, s.created_at, s.class_id,
                    s.paste_small_count, s.paste_large_count, s.blur_count,
                    c.name AS class_name, c.code AS class_code
             FROM students s
             JOIN classes c ON c.id = s.class_id
             WHERE c.teacher_id = ?
             ORDER BY s.created_at DESC'
        );
        $studentStmt->execute([$teacher['id']]);
        $studentRows = $studentStmt->fetchAll();

        $students = [];
        foreach ($studentRows as $row) {
            $students[$row['token']] = format_student_row($row, $now);
        }

        json_response([
            'teacher' => [
                'id' => $teacher['id'],
                'name' => $teacher['name'],
            ],
            'classes' => array_map(static fn(array $c) => [
                'id' => (int) $c['id'],
                'name' => $c['name'],
                'code' => $c['code'],
                'student_count' => (int) $c['student_count'],
                'created_at' => (int) $c['created_at'],
            ], $classes),
            'students' => $students,
            'now' => $now,
        ]);
    }

    if ($method === 'POST' && $path === '/api/teacher/classes') {
        $teacher = require_teacher();
        $data = request_json();
        $name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
        if ($name === '') {
            json_response(['success' => false, 'error' => 'invalid_name'], 400);
        }

        $code = generate_class_code();
        $now = time();
        $pdo = db();
        $stmt = $pdo->prepare('INSERT INTO classes (teacher_id, name, code, created_at) VALUES (?, ?, ?, ?)');
        $stmt->execute([$teacher['id'], $name, $code, $now]);

        json_response([
            'success' => true,
            'class' => [
                'id' => (int) $pdo->lastInsertId(),
                'name' => $name,
                'code' => $code,
                'student_count' => 0,
                'created_at' => $now,
            ],
        ]);
    }

    if ($method === 'POST' && $path === '/api/teacher/classes/update') {
        $teacher = require_teacher();
        $data = request_json();
        $id = (int) ($data['id'] ?? 0);
        $name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
        if ($id <= 0 || $name === '') {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $stmt = db()->prepare('UPDATE classes SET name = ? WHERE id = ? AND teacher_id = ?');
        $stmt->execute([$name, $id, $teacher['id']]);
        json_response(['success' => true]);
    }

    if ($method === 'POST' && $path === '/api/teacher/classes/regenerate') {
        $teacher = require_teacher();
        $data = request_json();
        $id = (int) ($data['id'] ?? 0);
        if ($id <= 0) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $code = generate_class_code();
        $stmt = db()->prepare('UPDATE classes SET code = ? WHERE id = ? AND teacher_id = ?');
        $stmt->execute([$code, $id, $teacher['id']]);
        json_response(['success' => true, 'code' => $code]);
    }

    if ($method === 'POST' && $path === '/api/teacher/classes/delete') {
        $teacher = require_teacher();
        $data = request_json();
        $id = (int) ($data['id'] ?? 0);
        if ($id <= 0) {
            json_response(['success' => false, 'error' => 'invalid_request'], 400);
        }

        $stmt = db()->prepare('DELETE FROM classes WHERE id = ? AND teacher_id = ?');
        $stmt->execute([$id, $teacher['id']]);
        json_response(['success' => true]);
    }
}
