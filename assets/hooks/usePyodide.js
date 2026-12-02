import {useEffect, useRef, useState} from "https://esm.sh/react@18.2.0";
import {api} from "../api.js";

const PY_STATUS_LABELS = {
    idle: 'Python не завантажено',
    loading: 'Завантаження Python…',
    ready: 'Python готовий',
    running: 'Виконується…',
    error: 'Помилка Python'
};

export function usePyodide(codeRef) {
    const [pyStatus, setPyStatus] = useState('idle');
    const [output, setOutput] = useState([]);
    const [stdinText, setStdinText] = useState('');
    const workerRef = useRef(null);
    const stdinRef = useRef(stdinText);
    const consoleBodyRef = useRef(null);

    stdinRef.current = stdinText;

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

    return {
        output,
        clearOutput: () => setOutput([]),
        stdinText,
        setStdinText,
        consoleBodyRef,
        runCode,
        stopCode,
        isBusy: pyStatus === 'loading' || pyStatus === 'running',
        pyStatusLabel: PY_STATUS_LABELS[pyStatus] || ''
    };
}
