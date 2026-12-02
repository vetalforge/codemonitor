import {useEffect, useState} from "https://esm.sh/react@18.2.0";
import {api, h, postJson, studentNameOrId} from "../api.js";
import {CodeEditor} from "../components/CodeEditor.js";
import {AdminLoginModal} from "./AdminLoginModal.js";

export function AdminApp() {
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

    // Sort newest students first (by created_at descending)
    const sortedEntries = Object.entries(students).sort(([, a], [, b]) => {
        return (b.created_at || 0) - (a.created_at || 0);
    });
    const expanded = expandedId ? students[expandedId] : null;

    return h('main', {className: 'page'},
        !authenticated && h(AdminLoginModal, {onSuccess: () => setAuthenticated(true)}),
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
