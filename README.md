# Student Code Monitoring System

A web-based system for monitoring students while they write code during programming lessons.

The system allows a teacher to monitor up to 16 students simultaneously, view their current code, and track changes in near real time.

## Key Features

### Student Interface
- Python 3+ code editor powered by CodeMirror 6.
- Python syntax highlighting.
- Line numbers.
- Automatic code synchronization with the server.
- Individual page for each student.
- No code execution capability.

### Teacher Dashboard
- Simultaneous monitoring of up to 16 students.
- 4×4 grid layout displaying student editors.
- Real-time viewing of each student's current code.
- Automatic updates without page reloads.
- `online/offline` student status indicators.
- Ability to open an individual student's editor in an expanded view.

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React |
| Code Editor | CodeMirror 6 |
| Syntax Highlighting | Python |
| Backend | PHP 8.2+ |
| Data Exchange | HTTP API, Fetch API |
| Data Storage | JSON files |
| File Access Synchronization | `flock()` |

## Architectural Features

- Data exchange is handled through HTTP polling without WebSockets.
- Code changes are sent to the server using a debounce mechanism to avoid unnecessary HTTP requests.
- Each student's current state is stored in a separate JSON file.
- Code change history is not stored.
- Concurrent file access is synchronized using `flock()`.
- Student activity is monitored through a heartbeat mechanism.
- Student code is never executed on either the client or the server.

## API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/code` | Submit the student's current code |
| GET | `/api/session` | Retrieve the current state of all students |
| POST | `/api/heartbeat` | Update the student's activity status |

## Environment Requirements

The system requires:

- PHP 8.2 or later.
- HTTPS support.
- Static file hosting.
- Write access to the `storage` directory.

The system is designed to run on standard PHP shared hosting.

The following are not required:
- Laravel.
- Node.js on the server.
- WebSockets.
- Redis.
- MySQL.
- Docker.
- Supervisor.
- A continuously running server process.

## MVP Limitations

The first version does not include:

- Python code execution.
- Automatic task evaluation.
- Work history storage.
- Database integration.
- User registration.
- Grading system.
- Chat functionality.
- Collaborative editing.
- Project file management.
- Terminal access.

## Future Development

The architecture allows for future expansion with the following features:

- Python code execution in an isolated environment.
- Creation and management of programming assignments.
- Full user authentication.
- Student work history.
- Automatic assignment evaluation.
- Grading system.
- Lesson management.

Any future execution of student code must take place in a separate isolated process or container, outside the web application's PHP process.

## Project Status

The project is currently under development.

The primary goal of the first version is to provide reliable simultaneous monitoring of up to 16 students while they write Python code during programming lessons.