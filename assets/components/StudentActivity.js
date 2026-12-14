import {useEffect, useState} from "https://esm.sh/react@18.2.0";
import {api, h, postJson, studentNameOrId} from "../api.js";

export function hasPasteWarning(student) {
    return ((student?.paste_small_count || 0) + (student?.paste_large_count || 0)) > 0;
}

export function StudentActivityBadges({student, onOpenStats}) {
    const small = student?.paste_small_count || 0;
    const large = student?.paste_large_count || 0;
    const totalPastes = small + large;
    const blurs = student?.blur_count || 0;

    if (totalPastes === 0 && blurs === 0) {
        return null;
    }

    return h("div", {className: "activity-badges"},
        totalPastes > 0 && h("button", {
            type: "button",
            className: `activity-badge ${large > 0 ? "danger" : "warn"}`,
            title: `Підозрілі зовнішні вставки: ${small} малих (≤30), ${large} великих (>30). Натисніть для деталей.`,
            onClick: (e) => {
                e.stopPropagation();
                onOpenStats();
            }
        }, large > 0 ? `⚠ ${totalPastes} (${large} вел.)` : `⚠ ${totalPastes}`),
        blurs > 0 && h("button", {
            type: "button",
            className: "activity-badge blur",
            title: `Вкладка втрачала фокус: ${blurs} раз(ів). Натисніть для деталей.`,
            onClick: (e) => {
                e.stopPropagation();
                onOpenStats();
            }
        }, `👁 ${blurs}`)
    );
}

function formatTime(ts) {
    if (!ts) return "";
    return new Date(ts * 1000).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit", second: "2-digit"});
}

function eventLabel(ev) {
    if (ev.type === "paste_large") return `Велика вставка (${ev.chars} симв.)`;
    if (ev.type === "paste_small") return `Мала вставка (${ev.chars} симв.)`;
    return "Втрата фокусу вкладки";
}

export function StudentActivityModal({studentId, student, onClose, onResetDone}) {
    const [loading, setLoading] = useState(true);
    const [events, setEvents] = useState([]);
    const [counts, setCounts] = useState({
        paste_small_count: student?.paste_small_count || 0,
        paste_large_count: student?.paste_large_count || 0,
        blur_count: student?.blur_count || 0
    });
    const [resetting, setResetting] = useState(false);

    async function loadEvents() {
        setLoading(true);
        try {
            const resp = await fetch(api(`/api/student/events?token=${encodeURIComponent(studentId)}`));
            if (!resp.ok) return;
            const data = await resp.json();
            if (data.counts) setCounts(data.counts);
            if (Array.isArray(data.events)) setEvents(data.events);
        } catch {}
        finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadEvents();
    }, [studentId]);

    async function resetStats() {
        if (resetting) return;
        setResetting(true);
        try {
            await postJson("/api/student/events/reset", {token: studentId});
            setCounts({paste_small_count: 0, paste_large_count: 0, blur_count: 0});
            setEvents([]);
            onResetDone?.(studentId);
        } catch {}
        finally {
            setResetting(false);
        }
    }

    return h("div", {className: "modal-backdrop", onClick: onClose},
        h("section", {className: "modal activity-modal", onClick: (e) => e.stopPropagation()},
            h("div", {className: "card-head"},
                h("div", {className: "card-title-wrap"},
                    h("span", {className: "card-title"}, `Активність: ${studentNameOrId(student, studentId)}`),
                    student?.class_name && h("span", {className: "card-badge"}, student.class_name)
                ),
                h("div", {className: "card-actions"},
                    h("button", {
                        type: "button",
                        className: "reset-btn",
                        disabled: resetting,
                        onClick: resetStats
                    }, resetting ? "..." : "Скинути статистику"),
                    h("button", {type: "button", className: "close-btn", onClick: onClose}, "Закрити")
                )
            ),
            h("div", {className: "activity-summary"},
                h("div", {className: `activity-stat ${counts.paste_large_count > 0 ? "danger" : ""}`},
                    h("span", {className: "activity-stat-val"}, counts.paste_large_count),
                    h("span", {className: "activity-stat-label"}, "Великі вставки (>30)")
                ),
                h("div", {className: `activity-stat ${counts.paste_small_count > 0 ? "warn" : ""}`},
                    h("span", {className: "activity-stat-val"}, counts.paste_small_count),
                    h("span", {className: "activity-stat-label"}, "Малі вставки (≤30)")
                ),
                h("div", {className: "activity-stat"},
                    h("span", {className: "activity-stat-val"}, counts.blur_count),
                    h("span", {className: "activity-stat-label"}, "Втрат фокусу вкладки")
                )
            ),
            h("div", {className: "activity-log"},
                loading
                    ? h("div", {className: "activity-empty"}, "Завантаження...")
                    : events.length === 0
                        ? h("div", {className: "activity-empty"}, "Подій поки не зафіксовано.")
                        : events.map((ev) =>
                            h("div", {key: ev.id, className: `activity-item ${ev.type}`},
                                h("div", {className: "activity-item-head"},
                                    h("span", {className: `activity-tag ${ev.type}`}, eventLabel(ev)),
                                    h("span", {className: "activity-time"}, formatTime(ev.created_at))
                                ),
                                ev.snippet && h("pre", {className: "activity-snippet"}, ev.snippet)
                            )
                        )
            )
        )
    );
}
