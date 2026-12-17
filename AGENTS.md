# Project Guidelines

## Architecture & Stack
- **Backend:** Plain PHP 8.2+ (no frameworks, no database, no Composer).
- **Storage:** Per-student JSON files in `storage/students/`, synchronized with `flock()`.
- **Frontend:** Vanilla ES modules with React and CodeMirror 6 (no Node/npm build step).
- **Python Execution:** Client-side only, inside an isolated Web Worker (`assets/pyodide-worker.js`) using Pyodide. Never execute student code on the server.
- **Hybrid `input()` (stdin):** Synchronous interactive `input()` via `SharedArrayBuffer` + `Atomics.wait()` when `window.crossOriginIsolated` is active (COOP/COEP headers in `.htaccess`, `src/view.php`, or injected by `coi-sw.js` Service Worker on HTTPS hosts that strip headers), with automatic fallback to pre-filled batch stdin when `SharedArrayBuffer` is unavailable or `?stdin=batch` is passed in the URL.
- **Auth:** Admin session auth (`$_SESSION['is_admin']`), password configured in `config.php` or `.env` (`ADMIN_PASSWORD`).

## Environment & Commands (Windows / PowerShell)
- Search files with `Select-String` (ripgrep/`rg` is not installed).
- Syntax-check PHP changes with `php -l index.php` (or target PHP file).
- Runs under XAMPP Apache or PHP built-in server (`php -S`).

## Token-Saving Rules
- Do not read `storage/students/*.json` or `.idea/*` unless explicitly asked.
- Keep edits and file reads targeted (search symbols first, read only relevant line ranges).
