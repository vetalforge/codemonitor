import {createRoot} from "https://esm.sh/react-dom@18.2.0/client";
import {api, h} from "./api.js";
import {StudentApp} from "./student/StudentApp.js";
import {AdminApp} from "./admin/AdminApp.js";
import {TeacherApp} from "./teacher/TeacherApp.js";

function ensureCrossOriginIsolation() {
    if (window.crossOriginIsolated) {
        sessionStorage.removeItem('coi_reloaded');
        return;
    }
    const forceBatch = new URLSearchParams(window.location.search).get('stdin') === 'batch';
    if (forceBatch || !window.isSecureContext || !('serviceWorker' in navigator)) {
        return;
    }
    if (navigator.serviceWorker.controller || sessionStorage.getItem('coi_reloaded')) {
        return;
    }

    const triggerReload = () => {
        if (!window.crossOriginIsolated && !sessionStorage.getItem('coi_reloaded')) {
            sessionStorage.setItem('coi_reloaded', '1');
            window.location.reload();
        }
    };

    navigator.serviceWorker.register(api('/coi-sw.js')).then((reg) => {
        if (reg.active && !navigator.serviceWorker.controller) {
            triggerReload();
            return;
        }
        const worker = reg.installing || reg.waiting;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') {
                triggerReload();
            }
        });
    }).catch(() => {
        // Ignore SW registration errors and fall back to batch stdin.
    });
}

if (window.APP_MODE === 'student') {
    ensureCrossOriginIsolation();
}

const root = createRoot(document.getElementById('root'));
if (window.APP_MODE === 'student') {
    root.render(h(StudentApp, {studentId: window.STUDENT_ID}));
} else if (window.APP_MODE === 'teacher') {
    root.render(h(TeacherApp));
} else {
    root.render(h(AdminApp));
}
