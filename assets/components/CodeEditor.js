import {useEffect, useRef} from "https://esm.sh/react@18.2.0";
// All CodeMirror packages are resolved together by the CDN. Previously fixed,
// incompatible package versions created different language-parser instances.
import {EditorState} from "https://esm.sh/@codemirror/state";
import {EditorView, keymap, lineNumbers} from "https://esm.sh/@codemirror/view";
import {defaultKeymap, history, historyKeymap, indentWithTab} from "https://esm.sh/@codemirror/commands";
import {bracketMatching, defaultHighlightStyle, indentOnInput, indentUnit, syntaxHighlighting} from "https://esm.sh/@codemirror/language";
import {python} from "https://esm.sh/@codemirror/lang-python";
import {h} from "../api.js";

function normalizeSnippet(text) {
    return String(text || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .join("\n")
        .trim();
}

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
        EditorView.updateListener.of((u) => {
            if (u.docChanged && onChange) emitChange(u.view);
        })
    ];
}

export function CodeEditor({value, onChange, onRun, onExternalPaste, readOnly = false, compact = false}) {
    const hostRef = useRef(null);
    const viewRef = useRef(null);
    const onChangeRef = useRef(onChange);
    const onRunRef = useRef(onRun);
    const onExternalPasteRef = useRef(onExternalPaste);
    const lastEmittedRef = useRef(value || "");

    useEffect(() => {onChangeRef.current = onChange;}, [onChange]);
    useEffect(() => {onRunRef.current = onRun;}, [onRun]);
    useEffect(() => {onExternalPasteRef.current = onExternalPaste;}, [onExternalPaste]);

    useEffect(() => {
        const hostEl = hostRef.current;
        if (!hostEl) return undefined;
        const view = new EditorView({
            parent: hostEl,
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

        const internalCopies = [];
        const rememberCopy = () => {
            let selected = view.state.selection.ranges
                .filter((r) => !r.empty)
                .map((r) => view.state.sliceDoc(r.from, r.to))
                .join("\n");
            if (!selected) {
                selected = window.getSelection?.()?.toString() || "";
            }
            const norm = normalizeSnippet(selected);
            if (!norm) return;
            const idx = internalCopies.indexOf(norm);
            if (idx !== -1) internalCopies.splice(idx, 1);
            internalCopies.push(norm);
            if (internalCopies.length > 10) internalCopies.shift();
        };
        const checkExternalInsert = (rawText, source) => {
            if (readOnly || !onExternalPasteRef.current || !rawText) return;
            const norm = normalizeSnippet(rawText);
            if (!norm) return;
            if (!internalCopies.includes(norm)) {
                onExternalPasteRef.current({
                    chars: rawText.length,
                    text: rawText,
                    source
                });
            }
        };
        const onCopy = () => rememberCopy();
        const onPaste = (event) => {
            const text = event.clipboardData?.getData("text/plain") || "";
            checkExternalInsert(text, "paste");
        };
        const onDrop = (event) => {
            const text = event.dataTransfer?.getData("text/plain") || "";
            checkExternalInsert(text, "drop");
        };

        if (!readOnly) {
            hostEl.addEventListener("copy", onCopy, true);
            hostEl.addEventListener("cut", onCopy, true);
            hostEl.addEventListener("paste", onPaste, true);
            hostEl.addEventListener("drop", onDrop, true);
        }

        const timer = readOnly ? null : window.setInterval(() => {
            if (!onChangeRef.current || !viewRef.current) return;
            const next = viewRef.current.state.doc.toString();
            if (next !== lastEmittedRef.current) {
                lastEmittedRef.current = next;
                onChangeRef.current(next);
            }
        }, 500);
        return () => {
            if (!readOnly) {
                hostEl.removeEventListener("copy", onCopy, true);
                hostEl.removeEventListener("cut", onCopy, true);
                hostEl.removeEventListener("paste", onPaste, true);
                hostEl.removeEventListener("drop", onDrop, true);
            }
            if (timer) window.clearInterval(timer);
            view.destroy();
            viewRef.current = null;
        };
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
