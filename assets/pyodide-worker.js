/* Web Worker for isolated Python execution via Pyodide */
const PYODIDE_INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/";

importScripts(`${PYODIDE_INDEX_URL}pyodide.js`);

let pyodide = null;
let pyodideLoading = null;

async function ensurePyodide() {
    if (pyodide) return pyodide;
    if (!pyodideLoading) {
        self.postMessage({type: "status", status: "loading"});
        pyodideLoading = loadPyodide({indexURL: PYODIDE_INDEX_URL})
            .then((instance) => {
                pyodide = instance;
                self.postMessage({type: "status", status: "ready"});
                return pyodide;
            })
            .catch((err) => {
                pyodideLoading = null;
                throw err;
            });
    }
    return pyodideLoading;
}

self.onmessage = async (event) => {
    const msg = event.data || {};
    if (msg.type === "init") {
        try {
            await ensurePyodide();
        } catch (err) {
            self.postMessage({type: "error", text: String(err?.message || err)});
        }
        return;
    }

    if (msg.type !== "run") return;

    const code = typeof msg.code === "string" ? msg.code : "";
    const stdinText = typeof msg.stdin === "string" ? msg.stdin : "";
    const sab = typeof SharedArrayBuffer !== "undefined" && msg.sab instanceof SharedArrayBuffer
        ? msg.sab
        : null;

    try {
        const py = await ensurePyodide();
        self.postMessage({type: "status", status: "running"});

        py.setStdout({
            batched: (line) => self.postMessage({type: "stdout", text: `${line}\n`})
        });
        py.setStderr({
            batched: (line) => self.postMessage({type: "stderr", text: `${line}\n`})
        });

        // Fresh globals dict per run so previous variables don't leak between executions.
        const globals = py.globals.get("dict")();
        const builtins = py.pyimport("builtins");

        if (sab) {
            const ctrl = new Int32Array(sab, 0, 2);
            const payload = new Uint8Array(sab, 8);
            const decoder = new TextDecoder();

            builtins.__cm_stdin_next__ = (promptText) => {
                const prompt = promptText ? String(promptText) : "";
                Atomics.store(ctrl, 0, 0);
                Atomics.store(ctrl, 1, 0);
                self.postMessage({type: "stdin_request", prompt});
                Atomics.wait(ctrl, 0, 0);

                if (Atomics.load(ctrl, 0) === 2) {
                    throw new Error("EOFError: Введення скасовано.");
                }

                const len = Math.max(0, Math.min(Atomics.load(ctrl, 1), payload.byteLength));
                // Copy out of SharedArrayBuffer before TextDecoder.decode (required by browsers).
                const bytes = payload.slice(0, len);
                return decoder.decode(bytes);
            };
        } else {
            const stdinLines = stdinText === "" ? [] : stdinText.replace(/\r\n/g, "\n").split("\n");
            let stdinIndex = 0;

            builtins.__cm_stdin_next__ = (promptText) => {
                const prompt = promptText ? String(promptText) : "";
                if (stdinIndex >= stdinLines.length) {
                    if (prompt) {
                        self.postMessage({type: "stdout", text: `${prompt}\n`});
                    }
                    throw new Error("EOFError: Вхідні дані (stdin) закінчилися. Додайте рядки у полі «Вхідні дані».");
                }
                const line = stdinLines[stdinIndex++];
                self.postMessage({type: "stdout", text: `${prompt}${line}\n`});
                return line;
            };
        }

        try {
            await py.runPythonAsync(
                `import builtins\ndef _cm_input(prompt=""):\n    return builtins.__cm_stdin_next__(prompt)\nbuiltins.input = _cm_input\n`,
                {globals}
            );

            await py.runPythonAsync(code, {globals});
            self.postMessage({type: "done", ok: true});
        } finally {
            delete builtins.__cm_stdin_next__;
            builtins.destroy();
            globals.destroy();
        }
    } catch (err) {
        self.postMessage({type: "error", text: String(err?.message || err)});
        self.postMessage({type: "done", ok: false});
    } finally {
        if (pyodide) {
            self.postMessage({type: "status", status: "ready"});
        }
    }
};
