<?php
declare(strict_types=1);

function render_page(string $title, string $mode, ?string $studentId = null): never {
    $adminAuth = $mode === 'admin' ? is_admin_authenticated() : false;
    $teacher = $mode === 'teacher' ? current_teacher() : null;
    ?>
    <!doctype html>
    <html lang="uk" data-theme="default">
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
            window.TEACHER_AUTH = <?= json_encode($teacher) ?>;
        </script>
        <script type="module" src="<?= htmlspecialchars(asset_url('/assets/app.js'), ENT_QUOTES, 'UTF-8') ?>"></script>
    </body>
    </html>
    <?php
    exit;
}
