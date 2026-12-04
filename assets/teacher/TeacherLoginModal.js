import {useState} from "https://esm.sh/react@18.2.0";
import {api, h} from "../api.js";

export function TeacherLoginModal({onSuccess}) {
    const [token, setToken] = useState('');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function submit() {
        const trimmed = token.trim();
        if (!trimmed || submitting) return;
        setSubmitting(true);
        setError('');
        try {
            const resp = await fetch(api('/api/teacher/login'), {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({token: trimmed})
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && data.teacher) {
                onSuccess(data.teacher);
                return;
            }
            setError(resp.status === 403 ? 'Невірний або заблокований токен викладача' : `Помилка (${resp.status})`);
        } catch {
            setError('Помилка з’єднання');
        } finally {
            setSubmitting(false);
        }
    }

    return h('div', {className: 'name-modal-backdrop'},
        h('div', {className: 'name-modal'},
            h('h2', null, 'Вхід для викладача'),
            h('p', {className: 'modal-subtext'}, 'Введіть персональний токен, отриманий від адміністратора'),
            h('input', {
                type: 'password',
                value: token,
                autoFocus: true,
                onInput: e => setToken(e.target.value),
                onKeyDown: e => {if (e.key === 'Enter') submit();},
                placeholder: 'Токен викладача (tch_...)'
            }),
            error && h('div', {className: 'auth-error'}, error),
            h('button', {type: 'button', disabled: submitting || !token.trim(), onClick: submit},
                submitting ? '...' : 'Увійти')
        )
    );
}
