<?php
declare(strict_types=1);

function handle_page_routes(string $method, string $path): void {
    if ($method === 'GET' && ($path === '/' || $path === '')) {
        header('Location: ' . asset_url('/student/editor'));
        exit;
    }

    if ($method === 'GET' && $path === '/admin') {
        render_page('Code Monitor — Superadmin', 'admin');
    }

    if ($method === 'GET' && $path === '/teacher') {
        render_page('Code Monitor — Викладач', 'teacher');
    }

    if ($method === 'GET' && $path === '/student/editor') {
        render_page('Python Editor — Student', 'student');
    }

    if ($method === 'GET' && preg_match('#^/student/(\d{2})$#', $path, $m)) {
        $studentId = $m[1];
        if (!is_student_id($studentId)) {
            http_response_code(404);
            echo 'Unknown student';
            exit;
        }
        render_page('Python Editor — Student ' . $studentId, 'student', $studentId);
    }
}
