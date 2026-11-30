import React, {useEffect, useRef, useState} from "https://esm.sh/react@18.2.0";
import {createRoot} from "https://esm.sh/react-dom@18.2.0/client";
// All CodeMirror packages are resolved together by the CDN. Previously fixed,
// incompatible package versions created different language-parser instances.
import {EditorState} from "https://esm.sh/@codemirror/state";
import {EditorView, keymap, lineNumbers} from "https://esm.sh/@codemirror/view";
import {defaultKeymap, history, historyKeymap, indentWithTab} from "https://esm.sh/@codemirror/commands";
import {bracketMatching, defaultHighlightStyle, indentOnInput, indentUnit, syntaxHighlighting} from "https://esm.sh/@codemirror/language";
import {python} from "https://esm.sh/@codemirror/lang-python";

const base = window.APP_BASE || "";
const api = (path) => `${base}${path}`;
const h = React.createElement;
const starterCode = "# Напишіть Python-код тут\n";

function editorExtensions({readOnly, onChange, onRun}) {
    const emitChange = (view) => {
        if (onChange) onChange(view.state.doc.toString());
    };
    const runBinding = onRun ? [{
        key: "Mod-Enter",
        run: () => {
            onRun();
            return true;
        }
    }] : [];
    return [
        lineNumbers(),
        history(),
        indentOnInput(),
        indentUnit.of("    "),
        EditorState.tabSize.of(4),
        bracketMatching(),
        python(),
        syntaxHighlighting(defaultHighlightStyle, {fallback: true}),
        keymap.of([...runBinding, indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        EditorView.lineWrapping,
        EditorView.domEventHandlers({
            input: (_, view) => {emitChange(view); return false;},
            paste: (_, view) => {window.setTimeout(() => emitChange(view), 0); return false;},
            drop:  (_, view) => {window.setTimeout(() => emitChange(view), 0); return false;},
        }),
        EditorView.updateListener.of((u) => {if (u.docChanged && onChange) emitChange(u.view);})
    ];
}

function CodeEditor({value, onChange, onRun, readOnly = false, compact = false}) {
    const hostRef = useRef(null);
    const viewRef = useRef(null);
    const onChangeRef = useRef(onChange);
    const onRunRef = useRef(onRun);
    const lastEmittedRef = useRef(value || "");

    useEffect(() => {onChangeRef.current = onChange;}, [onChange]);
    useEffect(() => {onRunRef.current = onRun;}, [onRun]);

    useEffect(() => {
        if (!hostRef.current) return undefined;
        const view = new EditorView({
            parent: hostRef.current,
            state: EditorState.create({
                doc: value || "",
                extensions: editorExtensions({
                    readOnly,
                    onChange: (next) => onChangeRef.current?.(next),
                    onRun: readOnly ? null : () => onRunRef.current?.()
                })
            })
        });
        viewRef.current = view;
        lastEmittedRef.current = value || "";
        const timer = readOnly ? null : window.setInterval(() => {
            if (!onChangeRef.current || !viewRef.current) return;
            const next = viewRef.current.state.doc.toString();
            if (next !== lastEmittedRef.current) {
                lastEmittedRef.current = next;
                onChangeRef.current(next);
            }
        }, 500);
        return () => {if (timer) window.clearInterval(timer); view.destroy(); viewRef.current = null;};
    }, [readOnly]);

    useEffect(() => {
        const view = viewRef.current;
        if (!view) return;
        const current = view.state.doc.toString();
        const next = value || "";
        if (current !== next) {
            lastEmittedRef.current = next;
            view.dispatch({changes: {from: 0, to: current.length, insert: next}});
        }
    }, [value]);

    return h("div", {className: `editor-wrap${compact ? " compact" : ""}`, ref: hostRef});
}

async function postJson(path, payload) {
    const resp = await fetch(api(path), {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
}

function StudentApp({studentId}) {
    const [name, setName] = useState(() => {
        const stored = localStorage.getItem('student_name');
        return stored && stored.trim() !== '' ? stored : null;
    });
    const [code, setCode] = useState(starterCode);
    const [state, setState] = useState('ready');
    const [pyStatus, setPyStatus] = useState('idle');
    const [output, setOutput] = useState([]);
    const [stdinText, setStdinText] = useState('');
    const saveTimer = useRef(null);
    const workerRef = useRef(null);
    const codeRef = useRef(code);
    const stdinRef = useRef(stdinText);
    const consoleBodyRef = useRef(null);
    const [showPrompt, setShowPrompt] = useState(!studentId && !name);
    const identifier = studentId || name;

    codeRef.current = code;
    stdinRef.current = stdinText;

    function resetLocalSession() {
        localStorage.removeItem('student_name');
        window.clearTimeout(saveTimer.current);
        setCode(starterCode);
        setName(null);
        setShowPrompt(true);
        setState('ready');
    }

    useEffect(() => {
        if (studentId) {
            fetch(api(`/api/student?student_name=${encodeURIComponent(studentId)}`))
                .then(r => r.json())
                .then(d => {
                    if (typeof d.code === 'string' && d.code) setCode(d.code);
                })
                .catch(() => setState('connection error'));
            postJson('/api/heartbeat', {student_name: identifier, create: true}).catch(() => setState('connection error'));
            const t = setInterval(() => postJson('/api/heartbeat', {student_name: identifier, create: true}).catch(() => setState('connection error')), 5000);
            return () => clearInterval(t);
        }
        if (!studentId && name) {
            let alive = true;
            fetch(api(`/api/student?student_name=${encodeURIComponent(name)}`))
                .then(r => r.json())
                .then(d => {
                    if (!alive) return;
                    if (!d.exists) {
                        // Session was reset by admin while client was away
                        resetLocalSession();
                        return;
                    }
                    if (typeof d.code === 'string' && d.code !== '') {
                        setCode(d.code);
                    }
                })
                .catch(() => setState('connection error'));

            const sendHeartbeat = () => {
                postJson('/api/heartbeat', {student_name: name})
                    .then(res => {
                        if (alive && res.reset) {
                            resetLocalSession();
                        }
                    })
                    .catch(() => setState('connection error'));
            };
            sendHeartbeat();
            const t = setInterval(sendHeartbeat, 5000);
            return () => {alive = false; clearInterval(t);};
        }
    }, [studentId, name]);

    function appendOutput(kind, text) {
        setOutput(prev => [...prev, {kind, text}]);
    }

    function ensureWorker() {
        if (workerRef.current) return workerRef.current;
        const worker = new Worker(api('/assets/pyodide-worker.js'));
        worker.onmessage = (event) => {
            const msg = event.data || {};
            if (msg.type === 'status') {
                setPyStatus(msg.status);
            } else if (msg.type === 'stdout') {
                appendOutput('stdout', msg.text);
            } else if (msg.type === 'stderr' || msg.type === 'error') {
                appendOutput('stderr', msg.text);
            } else if (msg.type === 'done') {
                setPyStatus('ready');
            }
        };
        worker.onerror = (err) => {
            appendOutput('stderr', `Worker error: ${err.message || 'unknown error'}\n`);
            setPyStatus('error');
        };
        workerRef.current = worker;
        return worker;
    }

    function runCode() {
        if (pyStatus === 'loading' || pyStatus === 'running') return;
        setOutput([]);
        const worker = ensureWorker();
        if (pyStatus === 'idle') {
            setPyStatus('loading');
        } else {
            setPyStatus('running');
        }
        worker.postMessage({
            type: 'run',
            code: codeRef.current,
            stdin: stdinRef.current
        });
    }

    function stopCode() {
        if (workerRef.current) {
            workerRef.current.terminate();
            workerRef.current = null;
        }
        setPyStatus('idle');
        appendOutput('system', '\n[Виконання зупинено]\n');
    }

    useEffect(() => {
        if (consoleBodyRef.current) {
            consoleBodyRef.current.scrollTop = consoleBodyRef.current.scrollHeight;
        }
    }, [output]);

    useEffect(() => {
        return () => {
            if (workerRef.current) {
                workerRef.current.terminate();
                workerRef.current = null;
            }
        };
    }, []);

    function scheduleSave(next) {
        setCode(next);
        if (!identifier) return;
        setState('editing');
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
            postJson('/api/code', {student_name: identifier, code: next})
                .then(() => setState('saved'))
                .catch(() => setState('connection error'));
        }, 300);
    }

    function NamePrompt() {
        const [input, setInput] = useState('');
        const [submitting, setSubmitting] = useState(false);

        async function submit() {
            const t = input.trim();
            if (!t || submitting) return;
            setSubmitting(true);
            try {
                await postJson('/api/heartbeat', {student_name: t, create: true});
                localStorage.setItem('student_name', t);
                setName(t);
                setShowPrompt(false);
            } catch {
                setState('connection error');
            } finally {
                setSubmitting(false);
            }
        }

        return h('div', {className: 'name-modal-backdrop'},
            h('div', {className: 'name-modal'},
                h('h2', null, 'Введіть ваше ім’я'),
                h('input', {
                    type: 'text',
                    value: input,
                    autoFocus: true,
                    onInput: e => setInput(e.target.value),
                    onKeyDown: e => {if (e.key === 'Enter') submit();},
                    placeholder: 'Ім’я та прізвище'
                }),
                h('button', {type: 'button', disabled: submitting, onClick: submit}, submitting ? '...' : 'Почати')
            )
        );
    }

    const studentLabel = studentId ? `Student ${studentId}` : name;
    const isBusy = pyStatus === 'loading' || pyStatus === 'running';
    const pyStatusLabel = {
        idle: 'Python не завантажено',
        loading: 'Завантаження Python…',
        ready: 'Python готовий',
        running: 'Виконується…',
        error: 'Помилка Python'
    }[pyStatus] || '';

    return h('main', {className: 'page'},
        showPrompt && h(NamePrompt),
        h('header', {className: 'topbar'},
            h('div', {className: 'topbar-brand'},
                h('h1', {className: 'title'}, 'PyPod'),
                studentLabel && h('span', {className: 'student-label'}, studentLabel)
            ),
            h('div', {className: 'topbar-actions'},
                h('span', {className: 'muted'}, pyStatusLabel),
                h('span', {className: 'muted'}, `· ${state}`),
                isBusy
                    ? h('button', {
                        className: 'stop-btn',
                        type: 'button',
                        onClick: stopCode
                    }, '■ Стоп')
                    : h('button', {
                        className: 'run-btn',
                        type: 'button',
                        title: 'Запустити (Ctrl+Enter)',
                        onClick: runCode
                    }, '▶ Запустити')
            )
        ),
        h('section', {className: 'student-shell'},
            h('div', {className: 'student-editor'},
                h(CodeEditor, {value: code, onChange: scheduleSave, onRun: runCode})
            ),
            h('aside', {className: 'student-console'},
                h('div', {className: 'console-head'},
                    h('span', {className: 'console-title'}, 'Консоль виводу'),
                    h('button', {
                        className: 'clear-btn',
                        type: 'button',
                        onClick: () => setOutput([])
                    }, 'Очистити')
                ),
                h('pre', {className: 'console-body', ref: consoleBodyRef},
                    output.length === 0
                        ? h('span', {className: 'console-placeholder'}, 'Натисніть «▶ Запустити» або Ctrl+Enter, щоб виконати код.')
                        : output.map((item, idx) =>
                            h('span', {key: idx, className: `console-line console-${item.kind}`}, item.text)
                        )
                ),
                h('details', {className: 'console-stdin'},
                    h('summary', null, 'Вхідні дані (stdin для input())'),
                    h('textarea', {
                        value: stdinText,
                        onInput: e => setStdinText(e.target.value),
                        placeholder: 'Кожен рядок — окремий input()',
                        rows: 3
                    })
                )
            )
        )
    );
}

function studentNameOrId(student, id) {
    return student?.name || `Student ${id}`;
}

function AdminApp() {
    const [authenticated, setAuthenticated] = useState(Boolean(window.ADMIN_AUTH));
    const [students, setStudents] = useState({});
    const [expandedId, setExpandedId] = useState(null);

    useEffect(() => {
        if (!authenticated) return undefined;
        let alive = true;
        async function load() {
            try {
                const resp = await fetch(api('/api/session'));
                if (resp.status === 401) {
                    if (alive) {
                        setAuthenticated(false);
                        setStudents({});
                    }
                    return;
                }
                const data = await resp.json();
                if (alive && data.students) {
                    setStudents(data.students);
                }
            } catch {}
        }
        load();
        const timer = setInterval(load, 800);
        return () => {alive = false; clearInterval(timer);};
    }, [authenticated]);

    async function resetStudent(id, e) {
        e.stopPropagation();
        try {
            const resp = await fetch(api('/api/reset'), {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({id})
            });
            if (resp.status === 401) {
                setAuthenticated(false);
                return;
            }
            if (!resp.ok) return;
            setStudents(prev => {
                const next = {...prev};
                delete next[id];
                return next;
            });
            if (expandedId === id) {
                setExpandedId(null);
            }
        } catch {}
    }

    async function logout() {
        try {
            await postJson('/api/admin/logout', {});
        } catch {}
        setStudents({});
        setExpandedId(null);
        setAuthenticated(false);
    }

    function AdminLoginModal() {
        const [password, setPassword] = useState('');
        const [error, setError] = useState('');
        const [submitting, setSubmitting] = useState(false);

        async function submit() {
            if (!password || submitting) return;
            setSubmitting(true);
            setError('');
            try {
                const resp = await fetch(api('/api/admin/login'), {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({password})
                });
                if (resp.ok) {
                    setAuthenticated(true);
                    return;
                }
                setError(resp.status === 403 ? 'Невірний пароль або токен' : `Помилка (${resp.status})`);
            } catch {
                setError('Помилка з’єднання');
            } finally {
                setSubmitting(false);
            }
        }

        return h('div', {className: 'name-modal-backdrop'},
            h('div', {className: 'name-modal'},
                h('h2', null, 'Доступ до панелі вчителя'),
                h('input', {
                    type: 'password',
                    value: password,
                    autoFocus: true,
                    onInput: e => setPassword(e.target.value),
                    onKeyDown: e => {if (e.key === 'Enter') submit();},
                    placeholder: 'Пароль або токен'
                }),
                error && h('div', {className: 'auth-error'}, error),
                h('button', {type: 'button', disabled: submitting, onClick: submit}, submitting ? '...' : 'Увійти')
            )
        );
    }

    // Sort newest students first (by created_at descending)
    const sortedEntries = Object.entries(students).sort(([, a], [, b]) => {
        return (b.created_at || 0) - (a.created_at || 0);
    });
    const expanded = expandedId ? students[expandedId] : null;

    return h('main', {className: 'page'},
        !authenticated && h(AdminLoginModal),
        h('header', {className: 'topbar'},
            h('h1', {className: 'title'}, 'PyPod'),
            h('div', {className: 'topbar-actions'},
                authenticated && h('span', {className: 'muted'}, `${sortedEntries.length} students · polling 800 ms`),
                authenticated && h('button', {className: 'close-btn', type: 'button', onClick: logout}, 'Вийти')
            )
        ),
        h('section', {className: 'admin-grid'},
            sortedEntries.map(([id, student]) =>
                h('article', {className: 'student-card', key: id},
                    h('div', {className: 'card-head'},
                        h('span', {className: 'card-title'}, studentNameOrId(student, id)),
                        h('div', {className: 'card-actions'},
                            h('span', {className: `status ${student?.online ? 'online' : ''}`},
                                student?.online ? 'online' : 'offline'),
                            h('button', {
                                className: 'reset-btn',
                                type: 'button',
                                title: 'Скинути сесію',
                                onClick: e => resetStudent(id, e)
                            }, '↺'),
                            h('button', {
                                className: 'open-btn',
                                type: 'button',
                                title: 'Збільшити',
                                onClick: () => setExpandedId(id)
                            }, '⛶')
                        )
                    ),
                    h(CodeEditor, {value: student?.code || '', readOnly: true, compact: true})
                )
            )
        ),
        expandedId && h('div', {className: 'modal-backdrop', onClick: () => setExpandedId(null)},
            h('section', {className: 'modal', onClick: e => e.stopPropagation()},
                h('div', {className: 'card-head'},
                    h('span', {className: 'card-title'}, studentNameOrId(expanded, expandedId)),
                    h('div', {className: 'card-actions'},
                        h('span', {className: `status ${expanded?.online ? 'online' : ''}`},
                            expanded?.online ? 'online' : 'offline'),
                        h('button', {
                            className: 'reset-btn',
                            type: 'button',
                            title: 'Скинути сесію',
                            onClick: e => resetStudent(expandedId, e)
                        }, 'Скинути'),
                        h('button', {className: 'close-btn', type: 'button', onClick: () => setExpandedId(null)}, 'Закрити')
                    )
                ),
                h(CodeEditor, {value: expanded?.code || '', readOnly: true})
            )
        )
    );
}

const root = createRoot(document.getElementById('root'));
if (window.APP_MODE === 'student') {
    root.render(h(StudentApp, {studentId: window.STUDENT_ID}));
} else {
    root.render(h(AdminApp));
}
