# Student Code Monitoring System

A web-based system for monitoring students while they write and run Python code during programming lessons.

The system allows a teacher to monitor students simultaneously, view their current code in near real time, and manage active sessions.

## Key Features

### Student Interface
- Python 3+ code editor powered by CodeMirror 6 with syntax highlighting and line numbers.
- Client-side Python execution in an isolated Web Worker powered by Pyodide.
- Automatic code synchronization with the server (debounced).
- Heartbeat mechanism to track online/offline activity.

### Teacher Dashboard (`/admin`)
- Password-protected admin session (`config.php` or `ADMIN_PASSWORD` in `.env`).
- Simultaneous monitoring grid displaying student editors and code in near real time.
- `online/offline` student status indicators (15s timeout).
- Ability to inspect an individual student's editor in an expanded view and reset student sessions.

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React (ESM, no build step) |
| Code Editor | CodeMirror 6 |
| Python Runtime | Pyodide (Web Worker) |
| Backend | PHP 8.2+ |
| Data Exchange | HTTP API, Fetch API (polling) |
| Data Storage | JSON files + `flock()` |

## Architectural Features

- Data exchange is handled through HTTP polling without WebSockets.
- Code changes are sent to the server using a debounce mechanism (`MAX_CODE_BYTES = 200000`).
- Each student's current state is stored in a separate JSON file in `storage/students/`.
- Concurrent file access is synchronized using `flock()`.
- Student activity is monitored through a heartbeat mechanism.
- Student code is executed only on the client inside a Web Worker (`assets/pyodide-worker.js`), never on the PHP server.

## API

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/code` | Public | Submit the student's current code |
| POST | `/api/heartbeat` | Public | Update the student's activity status |
| GET | `/api/student` | Public | Retrieve a single student's saved code |
| POST | `/api/admin/login` | Public | Start an authenticated admin session |
| POST | `/api/admin/logout` | Public | Destroy the admin session |
| GET | `/api/session` | Admin | Retrieve the current state of all students |
| POST | `/api/reset` | Admin | Reset/remove a student's stored session |

## Environment Requirements

- PHP 8.2 or later.
- Static file hosting (e.g., Apache / XAMPP).
- Write access to `storage/students/`.

The following are **not** required:
- Laravel, Composer, Node.js build pipeline, WebSockets, Redis, MySQL, or Docker.

## Project Status

Under active development. Designed to run on standard PHP shared hosting or local XAMPP without external backend dependencies.
