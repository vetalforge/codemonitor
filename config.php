<?php
declare(strict_types=1);

// Пароль (токен) для доступу до сторінки /admin.
// Також можна перевизначити змінною ADMIN_PASSWORD у файлі .env.
return [
    'admin_password' => 'admin123',

    // Інтервали опитування, heartbeat та автозбереження (у мілісекундах).
    'poll_interval_ms' => 2000,
    'heartbeat_interval_ms' => 10000,
    'autosave_debounce_ms' => 3000,
];
