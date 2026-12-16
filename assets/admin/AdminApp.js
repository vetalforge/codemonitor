import {useEffect, useState} from "https://esm.sh/react@18.2.0";
import {api, APP_CONFIG, h, postJson, studentNameOrId} from "../api.js";
import {CodeEditor} from "../components/CodeEditor.js";
import {hasPasteWarning, StudentActivityBadges, StudentActivityModal} from "../components/StudentActivity.js";
import {AdminLoginModal} from "./AdminLoginModal.js";

export function AdminApp() {
    const [authenticated, setAuthenticated] = useState(Boolean(window.ADMIN_AUTH));
    const [tab, setTab] = useState('monitor'); // 'monitor' | 'teachers'
    const [students, setStudents] = useState({});
    const [classes, setClasses] = useState([]);
    const [teachers, setTeachers] = useState([]);
    const [filterGroup, setFilterGroup] = useState('all'); // 'all' | 'noclass' | number(class_id)
    const [expandedId, setExpandedId] = useState(null);
    const [activityStudentId, setActivityStudentId] = useState(null);
    const [newTeacherName, setNewTeacherName] = useState('');
    const [copiedToken, setCopiedToken] = useState(null);
    const [busy, setBusy] = useState(false);

    async function loadSession(aliveRef = {current: true}) {
        try {
            const resp = await fetch(api('/api/session'));
            if (resp.status === 401) {
                if (aliveRef.current) {
                    setAuthenticated(false);
                    setStudents({});
                    setClasses([]);
                    setTeachers([]);
                }
                return;
            }
            const data = await resp.json();
            if (aliveRef.current) {
                if (data.students) setStudents(data.students);
                if (Array.isArray(data.classes)) setClasses(data.classes);
                if (Array.isArray(data.teachers)) setTeachers(data.teachers);
            }
        } catch {}
    }

    useEffect(() => {
        if (!authenticated) return undefined;
        const aliveRef = {current: true};
        loadSession(aliveRef);
        const timer = setInterval(() => loadSession(aliveRef), APP_CONFIG.pollIntervalMs);
        return () => {aliveRef.current = false; clearInterval(timer);};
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

    async function createTeacher(e) {
        e?.preventDefault();
        const name = newTeacherName.trim();
        if (!name || busy) return;
        setBusy(true);
        try {
            const res = await postJson('/api/admin/teachers', {name});
            setNewTeacherName('');
            if (res.teacher) {
                setTeachers(prev => [res.teacher, ...prev]);
            }
        } catch {}
        finally {
            setBusy(false);
        }
    }

    async function regenerateTeacherToken(t) {
        if (!window.confirm(`Перегенерувати токен для «${t.name}»?\nСтарий токен перестане діяти, а викладача буде розлогінено.`)) {
            return;
        }
        try {
            const res = await postJson('/api/admin/teachers/regenerate', {id: t.id});
            if (res.token) {
                setTeachers(prev => prev.map(item => item.id === t.id ? {...item, token: res.token} : item));
            }
        } catch {}
    }

    async function forceLogoutTeacher(t) {
        try {
            await postJson('/api/admin/teachers/logout', {id: t.id});
        } catch {}
    }

    async function toggleTeacherActive(t) {
        try {
            await postJson('/api/admin/teachers/toggle', {id: t.id, is_active: !t.is_active});
            setTeachers(prev => prev.map(item => item.id === t.id ? {...item, is_active: !t.is_active} : item));
        } catch {}
    }

    async function deleteTeacher(t) {
        if (!window.confirm(`Видалити викладача «${t.name}»?\nУсі його класи буде видалено, а учні перейдуть у групу «Без класу».`)) {
            return;
        }
        try {
            await postJson('/api/admin/teachers/delete', {id: t.id});
            setTeachers(prev => prev.filter(item => item.id !== t.id));
            await loadSession();
        } catch {}
    }

    async function logout() {
        try {
            await postJson('/api/admin/logout', {});
        } catch {}
        setStudents({});
        setClasses([]);
        setTeachers([]);
        setExpandedId(null);
        setAuthenticated(false);
    }

    function copyToken(token) {
        navigator.clipboard?.writeText(token).catch(() => {});
        setCopiedToken(token);
        setTimeout(() => setCopiedToken(null), 1500);
    }

    const sortedEntries = Object.entries(students).sort(([, a], [, b]) => {
        return (b.created_at || 0) - (a.created_at || 0);
    });
    const noClassCount = sortedEntries.filter(([, s]) => !s.class_id).length;

    const visibleEntries = sortedEntries.filter(([, s]) => {
        if (filterGroup === 'all') return true;
        if (filterGroup === 'noclass') return !s.class_id;
        return s.class_id === filterGroup;
    });

    const expanded = expandedId ? students[expandedId] : null;

    return h('main', {className: 'page'},
        !authenticated && h(AdminLoginModal, {onSuccess: () => setAuthenticated(true)}),
        h('header', {className: 'topbar'},
            h('div', {className: 'topbar-brand'},
                h('h1', {className: 'title'},
                    h('a', {href: api('/'), className: 'title-link'}, 'PyPod')
                ),
                h('span', {className: 'student-label-visible'}, 'Суперадмін'),
                authenticated && h('div', {className: 'toolbar-tabs'},
                    h('button', {
                        type: 'button',
                        className: `tab-btn ${tab === 'monitor' ? 'active' : ''}`,
                        onClick: () => setTab('monitor')
                    }, `Монітор (${sortedEntries.length})`),
                    h('button', {
                        type: 'button',
                        className: `tab-btn ${tab === 'teachers' ? 'active' : ''}`,
                        onClick: () => setTab('teachers')
                    }, `Викладачі (${teachers.length})`)
                )
            ),
            h('div', {className: 'topbar-actions'},
                authenticated && h('span', {className: 'muted'}, `${visibleEntries.length} учнів · polling 800 ms`),
                authenticated && h('button', {className: 'close-btn', type: 'button', onClick: logout}, 'Вийти')
            )
        ),

        authenticated && tab === 'monitor' && h('section', {className: 'class-bar'},
            h('div', {className: 'class-filters'},
                h('button', {
                    type: 'button',
                    className: `class-chip ${filterGroup === 'all' ? 'active' : ''}`,
                    onClick: () => setFilterGroup('all')
                }, `Усі (${sortedEntries.length})`),
                h('button', {
                    type: 'button',
                    className: `class-chip ${filterGroup === 'noclass' ? 'active' : ''}`,
                    onClick: () => setFilterGroup('noclass')
                }, `Без класу (${noClassCount})`),
                classes.map(cls => {
                    const count = sortedEntries.filter(([, s]) => s.class_id === cls.id).length;
                    return h('button', {
                        key: cls.id,
                        type: 'button',
                        className: `class-chip ${filterGroup === cls.id ? 'active' : ''}`,
                        onClick: () => setFilterGroup(cls.id)
                    }, `${cls.name} · ${cls.teacher_name} (${count})`);
                })
            )
        ),

        authenticated && tab === 'monitor' && h('section', {className: 'admin-grid'},
            visibleEntries.map(([id, student]) =>
                h('article', {className: `student-card${hasPasteWarning(student) ? ' has-warning' : ''}`, key: id},
                    h('div', {className: 'card-head'},
                        h('div', {className: 'card-title-wrap'},
                            h('span', {className: 'card-title'}, studentNameOrId(student, id)),
                            h('span', {className: `card-badge ${student.class_name ? '' : 'muted-badge'}`},
                                student.class_name ? `${student.class_name}` : 'Без класу'),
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

        authenticated && tab === 'teachers' && h('section', {className: 'teacher-panel'},
            h('div', {className: 'teacher-panel-head'},
                h('h2', null, 'Керування викладачами'),
                h('form', {className: 'create-form', onSubmit: createTeacher},
                    h('input', {
                        type: 'text',
                        value: newTeacherName,
                        onInput: e => setNewTeacherName(e.target.value),
                        placeholder: 'Ім’я викладача (напр. Олена Петрівна)'
                    }),
                    h('button', {type: 'submit', className: 'run-btn', disabled: busy || !newTeacherName.trim()},
                        '+ Додати викладача')
                )
            ),
            teachers.length === 0
                ? h('div', {className: 'empty-banner'}, 'Викладачів ще немає. Додайте першого викладача, щоб видати йому токен входу на /teacher.')
                : h('div', {className: 'teacher-table-wrap'},
                    h('table', {className: 'teacher-table'},
                        h('thead', null,
                            h('tr', null,
                                h('th', null, 'Ім’я'),
                                h('th', null, 'Статус'),
                                h('th', null, 'Токен входу (/teacher)'),
                                h('th', null, 'Класів / Учнів'),
                                h('th', null, 'Дії')
                            )
                        ),
                        h('tbody', null,
                            teachers.map(t =>
                                h('tr', {key: t.id, className: t.is_active ? '' : 'row-disabled'},
                                    h('td', {'data-label': 'Ім’я'}, h('strong', null, t.name)),
                                    h('td', {'data-label': 'Статус'},
                                        h('span', {className: `status-pill ${t.is_active ? 'active' : 'blocked'}`},
                                            t.is_active ? 'Активний' : 'Заблокований')
                                    ),
                                    h('td', {'data-label': 'Токен входу'},
                                        h('div', {className: 'token-cell'},
                                            h('code', {className: 'token-code'}, t.token),
                                            h('button', {
                                                type: 'button',
                                                className: 'mini-btn',
                                                onClick: () => copyToken(t.token)
                                            }, copiedToken === t.token ? 'Скопійовано!' : 'Копіювати')
                                        )
                                    ),
                                    h('td', {'data-label': 'Класів / Учнів'}, `${t.class_count} / ${t.student_count}`),
                                    h('td', {'data-label': 'Дії'},
                                        h('div', {className: 'teacher-actions'},
                                            h('button', {
                                                type: 'button',
                                                className: 'mini-btn',
                                                onClick: () => regenerateTeacherToken(t)
                                            }, 'Новий токен'),
                                            h('button', {
                                                type: 'button',
                                                className: 'mini-btn',
                                                onClick: () => forceLogoutTeacher(t)
                                            }, 'Розлогинити'),
                                            h('button', {
                                                type: 'button',
                                                className: 'mini-btn',
                                                onClick: () => toggleTeacherActive(t)
                                            }, t.is_active ? 'Заблокувати' : 'Активувати'),
                                            h('button', {
                                                type: 'button',
                                                className: 'mini-btn danger',
                                                onClick: () => deleteTeacher(t)
                                            }, 'Видалити')
                                        )
                                    )
                                )
                            )
                        )
                    )
                )
        ),

        expandedId && h('div', {className: 'modal-backdrop', onClick: () => setExpandedId(null)},
            h('section', {className: 'modal', onClick: e => e.stopPropagation()},
                h('div', {className: 'card-head'},
                    h('div', {className: 'card-title-wrap'},
                        h('span', {className: 'card-title'}, studentNameOrId(expanded, expandedId)),
                        h('span', {className: `card-badge ${expanded?.class_name ? '' : 'muted-badge'}`},
                            expanded?.class_name ? expanded.class_name : 'Без класу'),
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
