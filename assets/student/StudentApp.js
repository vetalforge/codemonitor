import {useEffect, useRef, useState} from "https://esm.sh/react@18.2.0";
import {api, h, postJson, starterCode} from "../api.js";
import {CodeEditor} from "../components/CodeEditor.js";
import {usePyodide} from "../hooks/usePyodide.js";
import {NamePrompt} from "./NamePrompt.js";

export function StudentApp({studentId}) {
    const [name, setName] = useState(() => {
        const stored = localStorage.getItem('student_name');
        return stored && stored.trim() !== '' ? stored : null;
    });
    const [code, setCode] = useState(starterCode);
    const [state, setState] = useState('ready');
    const saveTimer = useRef(null);
    const codeRef = useRef(code);
    const [showPrompt, setShowPrompt] = useState(!studentId && !name);
    const identifier = studentId || name;

    codeRef.current = code;

    const {
        output,
        clearOutput,
        stdinText,
        setStdinText,
        consoleBodyRef,
        runCode,
        stopCode,
        isBusy,
        pyStatusLabel
    } = usePyodide(codeRef);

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

    const studentLabel = studentId ? `Student ${studentId}` : name;

    return h('main', {className: 'page'},
        showPrompt && h(NamePrompt, {
            onSuccess: (t) => {
                setName(t);
                setShowPrompt(false);
            },
            onError: () => setState('connection error')
        }),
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
                        onClick: clearOutput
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
