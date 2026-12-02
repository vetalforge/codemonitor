<?php
declare(strict_types=1);

function storage_dir(): string {
    return ROOT_DIR . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'students';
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
