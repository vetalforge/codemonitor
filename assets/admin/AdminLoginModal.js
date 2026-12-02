import {useState} from "https://esm.sh/react@18.2.0";
import {api, h} from "../api.js";

export function AdminLoginModal({onSuccess}) {
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function submit() {
        if (!password || submitting) return;
        setSubmitting(true);
        setError('');
        try {
            const resp = await fetch(api('/api/admin/login'), {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({password})
            });
            if (resp.ok) {
                onSuccess();
                return;
            }
            setError(resp.status === 403 ? 'Невірний пароль або токен' : `Помилка (${resp.status})`);
        } catch {
            setError('Помилка з’єднання');
        } finally {
            setSubmitting(false);
        }
    }

    return h('div', {className: 'name-modal-backdrop'},
        h('div', {className: 'name-modal'},
            h('h2', null, 'Доступ до панелі вчителя'),
            h('input', {
                type: 'password',
                value: password,
                autoFocus: true,
                onInput: e => setPassword(e.target.value),
                onKeyDown: e => {if (e.key === 'Enter') submit();},
                placeholder: 'Пароль або токен'
            }),
            error && h('div', {className: 'auth-error'}, error),
            h('button', {type: 'button', disabled: submitting, onClick: submit}, submitting ? '...' : 'Увійти')
        )
    );
}
