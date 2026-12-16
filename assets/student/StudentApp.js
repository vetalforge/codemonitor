import {useEffect, useRef, useState} from "https://esm.sh/react@18.2.0";
import {api, APP_CONFIG, getOrCreateStudentToken, h, postJson, resetStudentToken, starterCode} from "../api.js";
import {CodeEditor} from "../components/CodeEditor.js";
import {usePyodide} from "../hooks/usePyodide.js";
import {NamePrompt} from "./NamePrompt.js";

function ClassModal({currentClass, studentToken, onClose, onUpdated}) {
    const [codeInput, setCodeInput] = useState(currentClass?.code || '');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function saveClass(targetCode) {
        if (submitting) return;
        setSubmitting(true);
        setError('');
        try {
            const res = await postJson('/api/student/class', {
                student_token: studentToken,
                class_code: targetCode
            });
            onUpdated(res.class_id ? {
                id: res.class_id,
                name: res.class_name,
                code: res.class_code
            } : null);
            onClose();
        } catch (err) {
            if (err?.data?.error === 'class_not_found') {
                setError('Клас із таким кодом не знайдено.');
            } else {
                setError('Не вдалося змінити клас.');
            }
        } finally {
            setSubmitting(false);
        }
    }

    return h('div', {className: 'name-modal-backdrop', onClick: onClose},
        h('div', {className: 'name-modal', onClick: e => e.stopPropagation()},
            h('h2', null, 'Клас'),
            currentClass
                ? h('p', {className: 'modal-subtext'}, `Зараз ви в класі «${currentClass.name}» (${currentClass.code})`)
                : h('p', {className: 'modal-subtext'}, 'Зараз ви працюєте індивідуально (Без класу)'),
            h('input', {
                type: 'text',
                value: codeInput,
                autoFocus: true,
                onInput: e => setCodeInput(e.target.value.toUpperCase()),
                onKeyDown: e => {if (e.key === 'Enter') saveClass(codeInput.trim());},
                placeholder: 'Код класу (напр. K7M9P2)',
                maxLength: 12
            }),
            error && h('div', {className: 'auth-error'}, error),
            h('div', {className: 'modal-btn-row'},
                h('button', {
                    type: 'button',
                    disabled: submitting || !codeInput.trim(),
                    onClick: () => saveClass(codeInput.trim())
                }, submitting ? '...' : 'Приєднатися'),
                currentClass && h('button', {
                    type: 'button',
                    className: 'secondary-btn',
                    disabled: submitting,
                    onClick: () => saveClass('')
                }, 'Вийти з класу'),
                h('button', {
                    type: 'button',
                    className: 'secondary-btn',
                    onClick: onClose
                }, 'Скасувати')
            )
        )
    );
}

export function StudentApp({studentId}) {
    const [name, setName] = useState(() => {
        const stored = localStorage.getItem('student_name');
        return stored && stored.trim() !== '' ? stored : null;
    });
    const [studentToken, setStudentToken] = useState(() => {
        return studentId ? `slot_${studentId}` : (localStorage.getItem('student_token') || null);
    });
    const [classInfo, setClassInfo] = useState(null);
    const [showClassModal, setShowClassModal] = useState(false);
    const [code, setCode] = useState(starterCode);
    const [state, setState] = useState('ready');
    const saveTimer = useRef(null);
    const codeRef = useRef(code);
    const [showPrompt, setShowPrompt] = useState(!studentId && !name);
    const activeToken = studentId ? `slot_${studentId}` : studentToken;

    codeRef.current = code;

    const {
        output,
        clearOutput,
        stdinText,
        setStdinText,
        isInteractiveStdin,
        pendingPrompt,
        submitStdin,
        consoleBodyRef,
        runCode,
        stopCode,
        isBusy,
        pyStatusLabel
    } = usePyodide(codeRef);

    const [stdinLine, setStdinLine] = useState('');
    const stdinInputRef = useRef(null);
    const wasBlurredRef = useRef(false);

    function reportStudentEvent(type, chars = 0, snippet = '') {
        if (!activeToken || showPrompt) return;
        postJson('/api/student/event', {
            student_token: activeToken,
            student_name: studentId || name,
            type,
            chars,
            snippet
        }).catch(() => {});
    }

    function handleExternalPaste({chars, text}) {
        const type = chars <= 30 ? 'paste_small' : 'paste_large';
        reportStudentEvent(type, chars, text);
    }

    useEffect(() => {
        if (!activeToken || showPrompt) return undefined;
        let blurTimer = null;

        const markFocusLost = () => {
            if (wasBlurredRef.current) return;
            wasBlurredRef.current = true;
            reportStudentEvent('blur');
        };
        const markFocusReturned = () => {
            if (blurTimer) {
                window.clearTimeout(blurTimer);
                blurTimer = null;
            }
            wasBlurredRef.current = false;
        };
        const onVisibilityChange = () => {
            if (document.hidden) {
                markFocusLost();
            } else {
                markFocusReturned();
            }
        };
        const onWindowBlur = () => {
            if (blurTimer) window.clearTimeout(blurTimer);
            blurTimer = window.setTimeout(() => {
                if (document.hidden || !document.hasFocus()) {
                    markFocusLost();
                }
            }, 100);
        };

        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('blur', onWindowBlur);
        window.addEventListener('focus', markFocusReturned);
        return () => {
            if (blurTimer) window.clearTimeout(blurTimer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('blur', onWindowBlur);
            window.removeEventListener('focus', markFocusReturned);
        };
    }, [activeToken, showPrompt, studentId, name]);

    useEffect(() => {
        if (pendingPrompt !== null) {
            setStdinLine('');
            stdinInputRef.current?.focus();
        }
    }, [pendingPrompt]);

    function resetLocalSession() {
        resetStudentToken();
        window.clearTimeout(saveTimer.current);
        setCode(starterCode);
        setName(null);
        setStudentToken(null);
        setClassInfo(null);
        setShowPrompt(true);
        setState('ready');
    }

    useEffect(() => {
        if (studentId) {
            fetch(api(`/api/student?student_name=${encodeURIComponent(studentId)}`))
                .then(r => r.json())
                .then(d => {
                    if (typeof d.code === 'string' && d.code) setCode(d.code);
                    if (d.class_id) setClassInfo({id: d.class_id, name: d.class_name, code: d.class_code});
                })
                .catch(() => setState('connection error'));
            postJson('/api/heartbeat', {student_name: studentId, create: true}).catch(() => setState('connection error'));
            const t = setInterval(() => postJson('/api/heartbeat', {student_name: studentId, create: true}).catch(() => setState('connection error')), APP_CONFIG.heartbeatIntervalMs);
            return () => clearInterval(t);
        }

        if (!studentId && name) {
            const token = studentToken || getOrCreateStudentToken();
            if (!studentToken) setStudentToken(token);

            let alive = true;
            fetch(api(`/api/student?student_token=${encodeURIComponent(token)}`))
                .then(r => r.json())
                .then(d => {
                    if (!alive) return;
                    if (!d.exists) {
                        resetLocalSession();
                        return;
                    }
                    if (typeof d.code === 'string' && d.code !== '') {
                        setCode(d.code);
                    }
                    setClassInfo(d.class_id ? {id: d.class_id, name: d.class_name, code: d.class_code} : null);
                })
                .catch(() => setState('connection error'));

            const sendHeartbeat = () => {
                postJson('/api/heartbeat', {student_token: token, student_name: name})
                    .then(res => {
                        if (alive && res.reset) {
                            resetLocalSession();
                        }
                    })
                    .catch(() => setState('connection error'));
            };
            sendHeartbeat();
            const t = setInterval(sendHeartbeat, APP_CONFIG.heartbeatIntervalMs);
            return () => {alive = false; clearInterval(t);};
        }
    }, [studentId, name]);

    function scheduleSave(next) {
        setCode(next);
        if (!activeToken) return;
        setState('editing');
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
            postJson('/api/code', {student_token: activeToken, student_name: studentId || name, code: next})
                .then(() => setState('saved'))
                .catch(() => setState('connection error'));
        }, APP_CONFIG.autosaveDebounceMs);
    }

    const studentLabel = studentId ? `Student ${studentId}` : name;

    function exportCode() {
        const rawName = (studentLabel || 'main').trim()
            .replace(/[^\p{L}\p{N}_-]+/gu, '_')
            .replace(/^_+|_+$/g, '');
        const filename = `${rawName || 'main'}.py`;
        const blob = new Blob([code], {type: 'text/x-python;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }

    return h('main', {className: 'page'},
        showPrompt && h(NamePrompt, {
            onSuccess: ({name: newName, token, classInfo: newClass}) => {
                setStudentToken(token);
                setName(newName);
                setClassInfo(newClass);
                setShowPrompt(false);
            },
            onError: () => setState('connection error')
        }),
        showClassModal && activeToken && h(ClassModal, {
            currentClass: classInfo,
            studentToken: activeToken,
            onClose: () => setShowClassModal(false),
            onUpdated: (nextClass) => setClassInfo(nextClass)
        }),
        h('header', {className: 'topbar'},
            h('div', {className: 'topbar-brand'},
                h('h1', {className: 'title'},
                    h('a', {href: api('/'), className: 'title-link'}, 'PyPod')
                ),
                studentLabel && h('span', {className: 'student-label-visible'}, studentLabel),
                !showPrompt && activeToken && h('button', {
                    type: 'button',
                    className: 'class-pill',
                    title: 'Натисніть, щоб приєднатися або змінити клас',
                    onClick: () => setShowClassModal(true)
                }, classInfo ? `Клас: ${classInfo.name}` : 'Без класу · + Клас')
            ),
            h('div', {className: 'topbar-actions'},
                h('span', {className: 'muted'}, pyStatusLabel),
                h('span', {className: 'muted'}, `· ${state}`),
                h('div', {className: 'topbar-btn-group'},
                    h('button', {
                        className: 'export-btn',
                        type: 'button',
                        title: 'Завантажити код у файл .py',
                        onClick: exportCode
                    }, '⬇ Зберегти'),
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
            )
        ),
        h('section', {className: 'student-shell'},
            h('div', {className: 'student-editor'},
                h(CodeEditor, {value: code, onChange: scheduleSave, onRun: runCode, onExternalPaste: handleExternalPaste})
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
                h('div', {className: 'console-body', ref: consoleBodyRef},
                    output.length === 0 && pendingPrompt === null
                        ? h('span', {className: 'console-placeholder'}, 'Натисніть «▶ Запустити» або Ctrl+Enter, щоб виконати код.')
                        : output.map((item, idx) =>
                            h('span', {key: idx, className: `console-line console-${item.kind}`}, item.text)
                        ),
                    pendingPrompt !== null && h('form', {
                        className: 'console-interactive-row',
                        onSubmit: (e) => {
                            e.preventDefault();
                            submitStdin(stdinLine);
                        }
                    },
                        pendingPrompt && h('span', {className: 'console-line console-stdout'}, pendingPrompt),
                        h('input', {
                            ref: stdinInputRef,
                            type: 'text',
                            enterKeyHint: 'send',
                            className: 'console-interactive-input',
                            value: stdinLine,
                            onInput: e => setStdinLine(e.target.value),
                            placeholder: 'Введіть значення…',
                            'aria-label': 'Ввід для input()'
                        }),
                        h('button', {
                            type: 'submit',
                            className: 'console-interactive-submit'
                        }, '↵')
                    )
                ),
                !isInteractiveStdin && h('details', {className: 'console-stdin'},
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
