# Student Code Monitoring System

A web-based system for monitoring students while they write and run Python code during programming lessons.

The system supports multiple teachers with isolated classes, a superadmin overview, and individual student sessions.

## Key Features

### Student Interface (`/student/editor`)
- Python 3+ code editor powered by CodeMirror 6 with syntax highlighting and line numbers.
- Client-side Python execution in an isolated Web Worker powered by Pyodide (`assets/pyodide-worker.js`).
- Hybrid `input()` support: synchronous interactive console input via `SharedArrayBuffer` + `Atomics.wait()` when Cross-Origin Isolation (`COOP`/`COEP`) is active (`HTTPS` or `localhost`, with automatic `coi-sw.js` Service Worker fallback for hosts that strip COOP/COEP headers), and automatic fallback to a pre-filled `stdin` textarea on non-isolated `HTTP` origins or when `?stdin=batch` is set in the URL.
- Optional class joining via a 6-character class code at login or anytime inside the editor (students without a class remain visible to the superadmin under **Без класу**).
- Unique per-browser `student_token` so students with identical names do not overwrite each other.
- Automatic code synchronization with the server (debounced) and heartbeat online/offline tracking.

### Teacher Dashboard (`/teacher`)
- Token-based teacher authentication (tokens are issued and managed by the superadmin).
- Create, rename, delete classes, and regenerate 6-character class join codes.
- Simultaneous monitoring grid displaying only students in the teacher's classes, with class filtering.
- `online/offline` student status indicators (15s timeout), expanded code view, and session reset.

### Superadmin Dashboard (`/admin`)
- Password-protected superadmin session (`config.php` or `ADMIN_PASSWORD` in `.env`).
- Full monitoring across all classes and teachers, plus the **Без класу** group for unassigned students.
- Teacher account management: create teachers, copy/regenerate tokens, force logout, block/unblock, and delete teachers.

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React (ESM, no build step) |
| Code Editor | CodeMirror 6 |
| Python Runtime | Pyodide (Web Worker) |
| Backend | PHP 8.2+ (`pdo_sqlite`) |
| Data Exchange | HTTP API, Fetch API (polling) |
| Data Storage | SQLite (`storage/codemonitor.sqlite`) |

## Architectural Features

- Data exchange is handled through HTTP polling without WebSockets.
- Code changes are sent to the server using a debounce mechanism (`MAX_CODE_BYTES = 200000`).
- Teachers, classes, and student states are stored in SQLite (`storage/codemonitor.sqlite`), initialized automatically on first request.
- Deleting a class or teacher automatically moves affected students to **Без класу** (`class_id = NULL`).
- Student code is executed only on the client inside a Web Worker (`assets/pyodide-worker.js`), never on the PHP server.

## Page Routes

| Path | Description |
|---|---|
| `/` | Redirects to `/student/editor` |
| `/student/editor` | Student Python editor |
| `/student/{01..16}` | Legacy numbered student slot editor |
| `/teacher` | Teacher dashboard (token login) |
| `/admin` | Superadmin dashboard (password login) |

## API

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/code` | Public | Submit the student's current code |
| POST | `/api/heartbeat` | Public | Register student / update activity status |
| GET | `/api/student` | Public | Retrieve a student's saved code and class info |
| POST | `/api/student/class` | Public | Join, switch, or leave a class by code |
| POST | `/api/teacher/login` | Public | Start an authenticated teacher session by token |
| POST | `/api/teacher/logout` | Public | Destroy the teacher session |
| GET | `/api/teacher/session` | Teacher | Retrieve teacher's classes and students |
| POST | `/api/teacher/classes` | Teacher | Create a new class |
| POST | `/api/teacher/classes/update` | Teacher | Rename a class |
| POST | `/api/teacher/classes/regenerate` | Teacher | Regenerate a class join code |
| POST | `/api/teacher/classes/delete` | Teacher | Delete a class (moves students to Без класу) |
| POST | `/api/admin/login` | Public | Start an authenticated superadmin session |
| POST | `/api/admin/logout` | Public | Destroy the superadmin session |
| GET | `/api/session` | Admin | Retrieve all students, classes, and teachers |
| POST | `/api/admin/teachers` | Admin | Create a teacher and generate their token |
| POST | `/api/admin/teachers/regenerate` | Admin | Regenerate a teacher's token and force logout |
| POST | `/api/admin/teachers/logout` | Admin | Force logout a teacher |
| POST | `/api/admin/teachers/toggle` | Admin | Enable or block a teacher |
| POST | `/api/admin/teachers/delete` | Admin | Delete a teacher |
| POST | `/api/reset` | Admin / Teacher | Reset/remove a student's stored session |

## Environment Requirements

- PHP 8.2 or later with `pdo_sqlite` enabled.
- Static file hosting with URL rewriting (e.g., Apache / XAMPP).
- Write access to `storage/` (for `codemonitor.sqlite`).

The following are **not** required:
- Laravel, Composer, Node.js build pipeline, WebSockets, Redis, MySQL, cURL, or Docker.

## Project Status

Under active development. Designed to run on standard PHP shared hosting or local XAMPP without external backend dependencies.
