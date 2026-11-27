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
const emptyStudents = Object.fromEntries(
    Array.from({length: 16}, (_, index) => {
        const id = String(index + 1).padStart(2, "0");
        return [id, {code: "", online: false, last_seen: 0}];
    }),
);
const starterCode = "# Напишіть Python-код тут\n";

function editorExtensions({readOnly, onChange}) {
    const emitChange = (view) => {
        if (onChange) {
            onChange(view.state.doc.toString());
        }
    };

    return [
        lineNumbers(),
        history(),
        indentOnInput(),
        indentUnit.of("    "),
        EditorState.tabSize.of(4),
        bracketMatching(),
        python(),
        syntaxHighlighting(defaultHighlightStyle, {fallback: true}),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        EditorView.lineWrapping,
        EditorView.domEventHandlers({
            input: (_event, view) => {
                emitChange(view);
                return false;
            },
            paste: (_event, view) => {
                window.setTimeout(() => emitChange(view), 0);
                return false;
            },
            drop: (_event, view) => {
                window.setTimeout(() => emitChange(view), 0);
                return false;
            },
        }),
        EditorView.updateListener.of((update) => {
            if (update.docChanged && onChange) {
                emitChange(update.view);
            }
        }),
    ];
}

function CodeEditor({value, onChange, readOnly = false, compact = false}) {
    const hostRef = useRef(null);
    const viewRef = useRef(null);
    const onChangeRef = useRef(onChange);
    const lastEmittedRef = useRef(value || "");

    useEffect(() => {
        onChangeRef.current = onChange;
    }, [onChange]);

    useEffect(() => {
        if (!hostRef.current) {
            return undefined;
        }

        const view = new EditorView({
            parent: hostRef.current,
            state: EditorState.create({
                doc: value || "",
                extensions: editorExtensions({
                    readOnly,
                    onChange: (nextValue) => onChangeRef.current?.(nextValue),
                }),
            }),
        });
        viewRef.current = view;
        lastEmittedRef.current = value || "";

        const emitIfChanged = () => {
            if (!onChangeRef.current || !viewRef.current) {
                return;
            }
            const nextValue = viewRef.current.state.doc.toString();
            if (nextValue !== lastEmittedRef.current) {
                lastEmittedRef.current = nextValue;
                onChangeRef.current(nextValue);
            }
        };
        const timer = readOnly ? null : window.setInterval(emitIfChanged, 500);

        return () => {
            if (timer) {
                window.clearInterval(timer);
            }
            view.destroy();
            viewRef.current = null;
        };
    }, [readOnly]);

    useEffect(() => {
        const view = viewRef.current;
        if (!view) {
            return;
        }
        const current = view.state.doc.toString();
        const next = value || "";
        if (current !== next) {
            lastEmittedRef.current = next;
            view.dispatch({
                changes: {from: 0, to: current.length, insert: next},
            });
        }
    }, [value]);

    return h("div", {className: `editor-wrap${compact ? " compact" : ""}`, ref: hostRef});
}

async function postJson(path, payload) {
    const response = await fetch(api(path), {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload),
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    return response.json();
}

function StudentApp({studentId}) {
    const [code, setCode] = useState(starterCode);
    const [state, setState] = useState("ready");
    const saveTimer = useRef(null);

    useEffect(() => {
        fetch(api("/api/session"))
            .then((response) => response.json())
            .then((data) => {
                const savedCode = data.students?.[studentId]?.code;
                if (typeof savedCode === "string" && savedCode !== "") {
                    setCode(savedCode);
                }
            })
            .catch(() => setState("connection error"));
        postJson("/api/heartbeat", {student_id: studentId}).catch(() => setState("connection error"));
        const timer = window.setInterval(() => {
            postJson("/api/heartbeat", {student_id: studentId}).catch(() => setState("connection error"));
        }, 5000);

        return () => window.clearInterval(timer);
    }, [studentId]);

    function scheduleSave(nextCode) {
        setCode(nextCode);
        setState("editing");
        window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => {
            postJson("/api/code", {student_id: studentId, code: nextCode})
                .then(() => setState("saved"))
                .catch(() => setState("connection error"));
        }, 300);
    }

    return h(
        "main",
        {className: "page"},
        h(
            "header",
            {className: "topbar"},
            h("h1", {className: "title"}, `Python Editor — Student ${studentId}`),
            h("span", {className: "muted"}, state),
        ),
        h(
            "section",
            {className: "student-shell"},
            h(
                "div",
                {className: "student-editor"},
                h(CodeEditor, {value: code, onChange: scheduleSave}),
            ),
        ),
    );
}

function AdminApp() {
    const [students, setStudents] = useState(emptyStudents);
    const [expandedId, setExpandedId] = useState(null);

    useEffect(() => {
        let alive = true;

        async function load() {
            try {
                const response = await fetch(api("/api/session"));
                const data = await response.json();
                if (alive && data.students) {
                    setStudents({...emptyStudents, ...data.students});
                }
            } catch {
                // Keep the last visible state during short network interruptions.
            }
        }

        load();
        const timer = window.setInterval(load, 800);
        return () => {
            alive = false;
            window.clearInterval(timer);
        };
    }, []);

    const ids = Object.keys(emptyStudents);
    const expanded = expandedId ? students[expandedId] : null;

    return h(
        "main",
        {className: "page"},
        h(
            "header",
            {className: "topbar"},
            h("h1", {className: "title"}, "Code Monitor"),
            h("span", {className: "muted"}, "16 students · polling 800 ms"),
        ),
        h(
            "section",
            {className: "admin-grid"},
            ids.map((id) => h(
                "article",
                {className: "student-card", key: id},
                h(
                    "div",
                    {className: "card-head"},
                    h("span", {className: "card-title"}, `Учень ${id}`),
                    h(
                        "span",
                        {className: `status ${students[id]?.online ? "online" : ""}`},
                        students[id]?.online ? "online" : "offline",
                    ),
                    h(
                        "button",
                        {
                            className: "open-btn",
                            type: "button",
                            title: "Збільшити",
                            onClick: () => setExpandedId(id),
                        },
                        "⛶",
                    ),
                ),
                h(CodeEditor, {value: students[id]?.code || "", readOnly: true, compact: true}),
            )),
        ),
        expandedId && h(
            "div",
            {className: "modal-backdrop", onClick: () => setExpandedId(null)},
            h(
                "section",
                {className: "modal", onClick: (event) => event.stopPropagation()},
                h(
                    "div",
                    {className: "card-head"},
                    h("span", {className: "card-title"}, `Учень ${expandedId}`),
                    h(
                        "span",
                        {className: `status ${expanded?.online ? "online" : ""}`},
                        expanded?.online ? "online" : "offline",
                    ),
                    h(
                        "button",
                        {className: "close-btn", type: "button", onClick: () => setExpandedId(null)},
                        "Закрити",
                    ),
                ),
                h(CodeEditor, {value: expanded?.code || "", readOnly: true}),
            ),
        ),
    );
}

const root = createRoot(document.getElementById("root"));

if (window.APP_MODE === "student") {
    root.render(h(StudentApp, {studentId: window.STUDENT_ID}));
} else {
    root.render(h(AdminApp));
}
