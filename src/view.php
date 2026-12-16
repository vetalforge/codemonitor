<?php
declare(strict_types=1);

function render_home_page(): never {
    header('Cache-Control: no-cache, must-revalidate');
    ?>
    <!doctype html>
    <html lang="uk" data-theme="default">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>PyPod — Python programming online dashboard</title>
        <link rel="stylesheet" href="<?= htmlspecialchars(asset_url('/assets/css/base.css'), ENT_QUOTES, 'UTF-8') ?>">
    </head>
    <body>
        <main class="home-page">
            <section class="home-card" aria-labelledby="home-title">
                <div class="home-accent" aria-hidden="true"></div>
                <div class="home-body">
                    <h1 id="home-title" class="home-logo">PyPod</h1>
                    <p class="home-subtitle">Python programming online dashboard</p>
                    <p class="home-desc">Пишіть і запускайте Python-код у браузері з моніторингом роботи класу в реальному часі.</p>
                    <div class="home-actions">
                        <a class="home-btn home-btn-primary" href="<?= htmlspecialchars(asset_url('/student/editor'), ENT_QUOTES, 'UTF-8') ?>">Перейти в редактор</a>
                        <a class="home-btn home-btn-secondary" href="<?= htmlspecialchars(asset_url('/teacher'), ENT_QUOTES, 'UTF-8') ?>">Вхід для викладача</a>
                    </div>
                </div>
            </section>
        </main>
    </body>
    </html>
    <?php
    exit;
}

function render_page(string $title, string $mode, ?string $studentId = null): never {
    header('Cache-Control: no-cache, must-revalidate');
    header('Cross-Origin-Opener-Policy: same-origin');
    header('Cross-Origin-Embedder-Policy: credentialless');
    $adminAuth = $mode === 'admin' ? is_admin_authenticated() : false;
    $teacher = $mode === 'teacher' ? current_teacher() : null;
    $styles = ['/assets/css/base.css'];
    if ($mode === 'student') {
        $styles[] = '/assets/css/student.css';
    } elseif ($mode === 'teacher') {
        $styles[] = '/assets/css/monitor.css';
    } elseif ($mode === 'admin') {
        $styles[] = '/assets/css/monitor.css';
        $styles[] = '/assets/css/admin.css';
    }
    ?>
    <!doctype html>
    <html lang="uk" data-theme="default">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title><?= htmlspecialchars($title, ENT_QUOTES, 'UTF-8') ?></title>
<?php foreach ($styles as $href): ?>
        <link rel="stylesheet" href="<?= htmlspecialchars(asset_url($href), ENT_QUOTES, 'UTF-8') ?>">
<?php endforeach; ?>
        <script type="importmap"><?= json_encode(asset_import_map(), JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
    </head>
    <body>
        <div id="root"></div>
        <script>
            window.APP_MODE = <?= json_encode($mode) ?>;
            window.STUDENT_ID = <?= json_encode($studentId) ?>;
            window.APP_BASE = <?= json_encode(base_url()) ?>;
            window.ADMIN_AUTH = <?= json_encode($adminAuth) ?>;
            window.TEACHER_AUTH = <?= json_encode($teacher) ?>;
            window.APP_CONFIG = <?= json_encode(client_config()) ?>;
            window.PYODIDE_WORKER_URL = <?= json_encode(asset_url('/assets/pyodide-worker.js'), JSON_UNESCAPED_SLASHES) ?>;
        </script>
        <script type="module" src="<?= htmlspecialchars(asset_url('/assets/app.js'), ENT_QUOTES, 'UTF-8') ?>"></script>
    </body>
    </html>
    <?php
    exit;
}
