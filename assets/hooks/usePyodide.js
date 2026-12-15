import {useEffect, useRef, useState} from "https://esm.sh/react@18.2.0";
import {api} from "../api.js";

const PY_STATUS_LABELS = {
    idle: 'Python не завантажено',
    loading: 'Завантаження Python…',
    ready: 'Python готовий',
    running: 'Виконується…',
    error: 'Помилка Python'
};

const SAB_BYTE_LENGTH = 65536;

function detectInteractiveStdin() {
    const forceBatch = new URLSearchParams(window.location.search).get('stdin') === 'batch';
    return !forceBatch && typeof SharedArrayBuffer !== 'undefined' && Boolean(window.crossOriginIsolated);
}

export function usePyodide(codeRef) {
    const [pyStatus, setPyStatus] = useState('idle');
    const [output, setOutput] = useState([]);
    const [stdinText, setStdinText] = useState('');
    const [pendingPrompt, setPendingPrompt] = useState(null);
    const [isInteractiveStdin] = useState(detectInteractiveStdin);
    const workerRef = useRef(null);
    const sabRef = useRef(null);
    const stdinRef = useRef(stdinText);
    const consoleBodyRef = useRef(null);

    stdinRef.current = stdinText;

    function appendOutput(kind, text) {
        setOutput(prev => [...prev, {kind, text}]);
    }

    function ensureWorker() {
        if (workerRef.current) return workerRef.current;
        const worker = new Worker(window.PYODIDE_WORKER_URL || api('/assets/pyodide-worker.js'));
        worker.onmessage = (event) => {
            const msg = event.data || {};
            if (msg.type === 'status') {
                setPyStatus(msg.status);
            } else if (msg.type === 'stdout') {
                appendOutput('stdout', msg.text);
            } else if (msg.type === 'stderr' || msg.type === 'error') {
                appendOutput('stderr', msg.text);
            } else if (msg.type === 'stdin_request') {
                setPendingPrompt(typeof msg.prompt === 'string' ? msg.prompt : '');
            } else if (msg.type === 'done') {
                setPendingPrompt(null);
                setPyStatus('ready');
            }
        };
        worker.onerror = (err) => {
            setPendingPrompt(null);
            appendOutput('stderr', `Worker error: ${err.message || 'unknown error'}\n`);
            setPyStatus('error');
        };
        workerRef.current = worker;
        return worker;
    }

    function runCode() {
        if (pyStatus === 'loading' || pyStatus === 'running') return;
        setOutput([]);
        setPendingPrompt(null);
        const worker = ensureWorker();
        if (pyStatus === 'idle') {
            setPyStatus('loading');
        } else {
            setPyStatus('running');
        }
        let sab = null;
        if (isInteractiveStdin) {
            if (!sabRef.current) {
                sabRef.current = new SharedArrayBuffer(SAB_BYTE_LENGTH);
            }
            sab = sabRef.current;
        }
        try {
            worker.postMessage({
                type: 'run',
                code: codeRef.current,
                stdin: stdinRef.current,
                sab
            });
        } catch {
            // Fallback to batch stdin if SharedArrayBuffer cannot be cloned to the worker.
            worker.postMessage({
                type: 'run',
                code: codeRef.current,
                stdin: stdinRef.current,
                sab: null
            });
        }
    }

    function submitStdin(value) {
        const sab = sabRef.current;
        if (!sab || pendingPrompt === null) return;
        const text = String(value ?? '');
        const ctrl = new Int32Array(sab, 0, 2);
        const payload = new Uint8Array(sab, 8);
        const encoded = new TextEncoder().encode(text);
        const len = Math.min(encoded.length, payload.byteLength);
        payload.set(encoded.subarray(0, len));
        Atomics.store(ctrl, 1, len);
        Atomics.store(ctrl, 0, 1);
        Atomics.notify(ctrl, 0, 1);

        appendOutput('stdout', `${pendingPrompt}${text}\n`);
        setPendingPrompt(null);
    }

    function stopCode() {
        if (workerRef.current) {
            workerRef.current.terminate();
            workerRef.current = null;
        }
        setPendingPrompt(null);
        setPyStatus('idle');
        appendOutput('system', '\n[Виконання зупинено]\n');
    }

    useEffect(() => {
        if (consoleBodyRef.current) {
            consoleBodyRef.current.scrollTop = consoleBodyRef.current.scrollHeight;
        }
    }, [output, pendingPrompt]);

    useEffect(() => {
        return () => {
            if (workerRef.current) {
                workerRef.current.terminate();
                workerRef.current = null;
            }
        };
    }, []);

    return {
        output,
        clearOutput: () => setOutput([]),
        stdinText,
        setStdinText,
        isInteractiveStdin,
        pendingPrompt,
        submitStdin,
        consoleBodyRef,
        runCode,
        stopCode,
        isBusy: pyStatus === 'loading' || pyStatus === 'running',
        pyStatusLabel: PY_STATUS_LABELS[pyStatus] || ''
    };
}
