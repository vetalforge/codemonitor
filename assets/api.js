import React from "https://esm.sh/react@18.2.0";

export const base = window.APP_BASE || "";
export const api = (path) => `${base}${path}`;
export const h = React.createElement;
export const starterCode = "# Напишіть Python-код тут\n";

const rawConfig = window.APP_CONFIG || {};
export const APP_CONFIG = {
    pollIntervalMs: Number(rawConfig.pollIntervalMs) > 0 ? Number(rawConfig.pollIntervalMs) : 2000,
    heartbeatIntervalMs: Number(rawConfig.heartbeatIntervalMs) > 0 ? Number(rawConfig.heartbeatIntervalMs) : 10000,
    autosaveDebounceMs: Number(rawConfig.autosaveDebounceMs) > 0 ? Number(rawConfig.autosaveDebounceMs) : 3000,
};

export async function postJson(path, payload) {
    const resp = await fetch(api(path), {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
        const err = new Error(`HTTP ${resp.status}`);
        err.status = resp.status;
        err.data = data;
        throw err;
    }
    return data;
}

export function getOrCreateStudentToken() {
    let token = localStorage.getItem("student_token");
    if (token && /^[a-zA-Z0-9_-]{8,64}$/.test(token)) {
        return token;
    }
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        token = "stu_" + crypto.randomUUID().replace(/-/g, "");
    } else {
        token = "stu_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
    localStorage.setItem("student_token", token);
    return token;
}

export function resetStudentToken() {
    localStorage.removeItem("student_token");
    localStorage.removeItem("student_name");
}

export function studentNameOrId(student, id) {
    return student?.name || `Student ${id}`;
}
