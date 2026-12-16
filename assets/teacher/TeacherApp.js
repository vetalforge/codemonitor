import {useEffect, useState} from "https://esm.sh/react@18.2.0";
import {api, APP_CONFIG, h, postJson, studentNameOrId} from "../api.js";
import {CodeEditor} from "../components/CodeEditor.js";
import {hasPasteWarning, StudentActivityBadges, StudentActivityModal} from "../components/StudentActivity.js";
import {TeacherLoginModal} from "./TeacherLoginModal.js";

export function TeacherApp() {
    const [teacher, setTeacher] = useState(window.TEACHER_AUTH || null);
    const [classes, setClasses] = useState([]);
    const [students, setStudents] = useState({});
    const [selectedClassId, setSelectedClassId] = useState('all');
    const [expandedId, setExpandedId] = useState(null);
    const [activityStudentId, setActivityStudentId] = useState(null);
    const [newClassName, setNewClassName] = useState('');
    const [editingClassId, setEditingClassId] = useState(null);
    const [editingClassName, setEditingClassName] = useState('');
    const [copiedCode, setCopiedCode] = useState(null);
    const [busy, setBusy] = useState(false);

    async function loadSession(aliveRef = {current: true}) {
        try {
            const resp = await fetch(api('/api/teacher/session'));
            if (resp.status === 401) {
                if (aliveRef.current) {
                    setTeacher(null);
                    setClasses([]);
                    setStudents({});
                }
                return;
            }
            const data = await resp.json();
            if (aliveRef.current) {
                if (data.teacher) setTeacher(data.teacher);
                if (Array.isArray(data.classes)) setClasses(data.classes);
                if (data.students) setStudents(data.students);
            }
        } catch {}
    }

    useEffect(() => {
        if (!teacher) return undefined;
        const aliveRef = {current: true};
        loadSession(aliveRef);
        const timer = setInterval(() => loadSession(aliveRef), APP_CONFIG.pollIntervalMs);
        return () => {
            aliveRef.current = false;
            clearInterval(timer);
        };
    }, [Boolean(teacher)]);

    async function createClass(e) {
        e?.preventDefault();
        const name = newClassName.trim();
        if (!name || busy) return;
        setBusy(true);
        try {
            const res = await postJson('/api/teacher/classes', {name});
            setNewClassName('');
            if (res.class) {
                setClasses(prev => [res.class, ...prev]);
                setSelectedClassId(res.class.id);
            }
        } catch {}
        finally {
            setBusy(false);
        }
    }

    async function saveClassName(id) {
        const name = editingClassName.trim();
        if (!name || busy) return;
        setBusy(true);
        try {
            await postJson('/api/teacher/classes/update', {id, name});
            setClasses(prev => prev.map(c => c.id === id ? {...c, name} : c));
            setEditingClassId(null);
            setEditingClassName('');
        } catch {}
        finally {
            setBusy(false);
        }
    }

    async function regenerateCode(id) {
        if (busy) return;
        setBusy(true);
        try {
            const res = await postJson('/api/teacher/classes/regenerate', {id});
            if (res.code) {
                setClasses(prev => prev.map(c => c.id === id ? {...c, code: res.code} : c));
            }
        } catch {}
        finally {
            setBusy(false);
        }
    }

    async function deleteClass(cls) {
        if (!window.confirm(`Видалити клас «${cls.name}»?\nУчні цього класу перейдуть у групу «Без класу».`)) {
            return;
        }
        setBusy(true);
        try {
            await postJson('/api/teacher/classes/delete', {id: cls.id});
            setClasses(prev => prev.filter(c => c.id !== cls.id));
            if (selectedClassId === cls.id) {
                setSelectedClassId('all');
            }
            await loadSession();
        } catch {}
        finally {
            setBusy(false);
        }
    }

    async function resetStudent(id, e) {
        e.stopPropagation();
        try {
            const resp = await fetch(api('/api/reset'), {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({id})
            });
            if (resp.status === 401) {
                setTeacher(null);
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
            await postJson('/api/teacher/logout', {});
        } catch {}
        setTeacher(null);
        setClasses([]);
        setStudents({});
        setExpandedId(null);
    }

    function copyCode(code) {
        navigator.clipboard?.writeText(code).catch(() => {});
        setCopiedCode(code);
        setTimeout(() => setCopiedCode(null), 1500);
    }

    const allEntries = Object.entries(students).sort(([, a], [, b]) => {
        return (b.created_at || 0) - (a.created_at || 0);
    });
    const visibleEntries = selectedClassId === 'all'
        ? allEntries
        : allEntries.filter(([, s]) => s.class_id === selectedClassId);

    const expanded = expandedId ? students[expandedId] : null;
    const selectedClass = classes.find(c => c.id === selectedClassId) || null;

    return h('main', {className: 'page'},
        !teacher && h(TeacherLoginModal, {onSuccess: (t) => setTeacher(t)}),
        h('header', {className: 'topbar'},
            h('div', {className: 'topbar-brand'},
                h('h1', {className: 'title'},
                    h('a', {href: api('/'), className: 'title-link'}, 'PyPod')
                ),
                teacher && h('span', {className: 'student-label-visible'}, `Викладач: ${teacher.name}`)
            ),
            h('div', {className: 'topbar-actions'},
                teacher && h('span', {className: 'muted'}, `${visibleEntries.length} учнів · polling 800 ms`),
                teacher && h('button', {className: 'close-btn', type: 'button', onClick: logout}, 'Вийти')
            )
        ),
        teacher && h('section', {className: 'class-bar'},
            h('div', {className: 'class-filters'},
                h('button', {
                    type: 'button',
                    className: `class-chip ${selectedClassId === 'all' ? 'active' : ''}`,
                    onClick: () => setSelectedClassId('all')
                }, `Усі класи (${allEntries.length})`),
                classes.map(cls => {
                    const count = allEntries.filter(([, s]) => s.class_id === cls.id).length;
                    return h('div', {
                        key: cls.id,
                        className: `class-chip-wrap ${selectedClassId === cls.id ? 'active' : ''}`
                    },
                        editingClassId === cls.id
                            ? h('div', {className: 'class-inline-edit'},
                                h('input', {
                                    type: 'text',
                                    value: editingClassName,
                                    autoFocus: true,
                                    onInput: e => setEditingClassName(e.target.value),
                                    onKeyDown: e => {
                                        if (e.key === 'Enter') saveClassName(cls.id);
                                        if (e.key === 'Escape') setEditingClassId(null);
                                    }
                                }),
                                h('button', {type: 'button', className: 'mini-btn', onClick: () => saveClassName(cls.id)}, '✓'),
                                h('button', {type: 'button', className: 'mini-btn', onClick: () => setEditingClassId(null)}, '✕')
                            )
                            : h('div', {className: 'class-chip-inner'},
                                h('button', {
                                    type: 'button',
                                    className: 'class-chip-main',
                                    onClick: () => setSelectedClassId(cls.id)
                                }, `${cls.name} (${count})`),
                                h('button', {
                                    type: 'button',
                                    className: 'code-badge',
                                    title: 'Натисніть, щоб скопіювати код класу',
                                    onClick: () => copyCode(cls.code)
                                }, copiedCode === cls.code ? 'Скопійовано!' : cls.code),
                                h('button', {
                                    type: 'button',
                                    className: 'mini-btn',
                                    title: 'Перейменувати клас',
                                    onClick: () => {
                                        setEditingClassId(cls.id);
                                        setEditingClassName(cls.name);
                                    }
                                }, '✎'),
                                h('button', {
                                    type: 'button',
                                    className: 'mini-btn',
                                    title: 'Згенерувати новий код класу',
                                    onClick: () => regenerateCode(cls.id)
                                }, '↻'),
                                h('button', {
                                    type: 'button',
                                    className: 'mini-btn danger',
                                    title: 'Видалити клас',
                                    onClick: () => deleteClass(cls)
                                }, '🗑')
                            )
                    );
                })
            ),
            h('form', {className: 'create-form', onSubmit: createClass},
                h('input', {
                    type: 'text',
                    value: newClassName,
                    onInput: e => setNewClassName(e.target.value),
                    placeholder: 'Назва нового класу (напр. 7-А)'
                }),
                h('button', {type: 'submit', className: 'run-btn', disabled: busy || !newClassName.trim()}, '+ Створити клас')
            )
        ),
        teacher && classes.length === 0 && h('div', {className: 'empty-banner'},
            'У вас ще немає жодного класу. Створіть перший клас вище та передайте його код учням.'
        ),
        teacher && classes.length > 0 && visibleEntries.length === 0 && h('div', {className: 'empty-banner'},
            selectedClass
                ? `У класі «${selectedClass.name}» поки немає учнів. Код для входу: ${selectedClass.code}`
                : 'У ваших класах поки немає активних учнів.'
        ),
        h('section', {className: 'admin-grid'},
            visibleEntries.map(([id, student]) =>
                h('article', {className: `student-card${hasPasteWarning(student) ? ' has-warning' : ''}`, key: id},
                    h('div', {className: 'card-head'},
                        h('div', {className: 'card-title-wrap'},
                            h('span', {className: 'card-title'}, studentNameOrId(student, id)),
                            student.class_name && h('span', {className: 'card-badge'}, student.class_name),
                            h(StudentActivityBadges, {student, onOpenStats: () => setActivityStudentId(id)})
                        ),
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
                    h('div', {className: 'card-title-wrap'},
                        h('span', {className: 'card-title'}, studentNameOrId(expanded, expandedId)),
                        expanded?.class_name && h('span', {className: 'card-badge'}, expanded.class_name),
                        h(StudentActivityBadges, {student: expanded, onOpenStats: () => setActivityStudentId(expandedId)})
                    ),
                    h('div', {className: 'card-actions'},
                        h('span', {className: `status ${expanded?.online ? 'online' : ''}`},
                            expanded?.online ? 'online' : 'offline'),
                        h('button', {
                            className: 'open-btn',
                            type: 'button',
                            onClick: () => setActivityStudentId(expandedId)
                        }, 'Активність'),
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
        ),
        activityStudentId && h(StudentActivityModal, {
            studentId: activityStudentId,
            student: students[activityStudentId],
            onClose: () => setActivityStudentId(null),
            onResetDone: (id) => setStudents(prev => prev[id] ? {
                ...prev,
                [id]: {...prev[id], paste_small_count: 0, paste_large_count: 0, blur_count: 0}
            } : prev)
        })
    );
}
