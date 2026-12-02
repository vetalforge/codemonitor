import {useEffect, useRef} from "https://esm.sh/react@18.2.0";
// All CodeMirror packages are resolved together by the CDN. Previously fixed,
// incompatible package versions created different language-parser instances.
import {EditorState} from "https://esm.sh/@codemirror/state";
import {EditorView, keymap, lineNumbers} from "https://esm.sh/@codemirror/view";
import {defaultKeymap, history, historyKeymap, indentWithTab} from "https://esm.sh/@codemirror/commands";
import {bracketMatching, defaultHighlightStyle, indentOnInput, indentUnit, syntaxHighlighting} from "https://esm.sh/@codemirror/language";
import {python} from "https://esm.sh/@codemirror/lang-python";
import {h} from "../api.js";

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

export function CodeEditor({value, onChange, onRun, readOnly = false, compact = false}) {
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
