<?php
declare(strict_types=1);

function db_path(): string {
    return ROOT_DIR . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'codemonitor.sqlite';
}

function db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dir = dirname(db_path());
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }

    $pdo = new PDO('sqlite:' . db_path(), null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec('PRAGMA busy_timeout = 5000');

    init_db_schema($pdo);
    return $pdo;
}

function init_db_schema(PDO $pdo): void {
    $pdo->exec(<<<'SQL'
        CREATE TABLE IF NOT EXISTS teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            token_plain TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            session_version INTEGER NOT NULL DEFAULT 1,
            created_at INTEGER NOT NULL,
            last_login_at INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            teacher_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            code TEXT NOT NULL UNIQUE,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS students (
            token TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            class_id INTEGER NULL,
            code TEXT NOT NULL DEFAULT '',
            last_seen INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            paste_small_count INTEGER NOT NULL DEFAULT 0,
            paste_large_count INTEGER NOT NULL DEFAULT 0,
            blur_count INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS student_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_token TEXT NOT NULL,
            event_type TEXT NOT NULL,
            char_count INTEGER NOT NULL DEFAULT 0,
            snippet TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            FOREIGN KEY (student_token) REFERENCES students(token) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id);
        CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);
        CREATE INDEX IF NOT EXISTS idx_student_events_token ON student_events(student_token, created_at DESC);
    SQL);

    ensure_student_telemetry_columns($pdo);
}

function ensure_student_telemetry_columns(PDO $pdo): void {
    $cols = [];
    foreach ($pdo->query('PRAGMA table_info(students)')->fetchAll() as $col) {
        $cols[$col['name']] = true;
    }

    $needed = [
        'paste_small_count' => 'INTEGER NOT NULL DEFAULT 0',
        'paste_large_count' => 'INTEGER NOT NULL DEFAULT 0',
        'blur_count' => 'INTEGER NOT NULL DEFAULT 0',
    ];

    foreach ($needed as $name => $def) {
        if (!isset($cols[$name])) {
            $pdo->exec("ALTER TABLE students ADD COLUMN {$name} {$def}");
        }
    }
}

function generate_class_code(): string {
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $max = strlen($alphabet) - 1;
    $stmt = db()->prepare('SELECT 1 FROM classes WHERE code = ? LIMIT 1');

    for ($attempt = 0; $attempt < 20; $attempt++) {
        $code = '';
        for ($i = 0; $i < 6; $i++) {
            $code .= $alphabet[random_int(0, $max)];
        }
        $stmt->execute([$code]);
        if (!$stmt->fetchColumn()) {
            return $code;
        }
    }

    return strtoupper(substr(bin2hex(random_bytes(4)), 0, 6));
}

function generate_teacher_token(): string {
    return 'tch_' . bin2hex(random_bytes(8));
}

function hash_teacher_token(string $token): string {
    return hash('sha256', trim($token));
}

function find_class_by_code(string $rawCode): ?array {
    $code = strtoupper(trim($rawCode));
    if ($code === '') {
        return null;
    }
    $stmt = db()->prepare(
        'SELECT c.id, c.teacher_id, c.name, c.code, t.name AS teacher_name
         FROM classes c
         JOIN teachers t ON t.id = c.teacher_id
         WHERE c.code = ? AND t.is_active = 1
         LIMIT 1'
    );
    $stmt->execute([$code]);
    $row = $stmt->fetch();
    return $row ?: null;
}
