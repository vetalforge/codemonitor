import React from "https://esm.sh/react@18.2.0";

export const base = window.APP_BASE || "";
export const api = (path) => `${base}${path}`;
export const h = React.createElement;
export const starterCode = "# Напишіть Python-код тут\n";

export async function postJson(path, payload) {
    const resp = await fetch(api(path), {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
}

export function studentNameOrId(student, id) {
    return student?.name || `Student ${id}`;
}
