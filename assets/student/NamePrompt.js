import {useState} from "https://esm.sh/react@18.2.0";
import {h, postJson} from "../api.js";

export function NamePrompt({onSuccess, onError}) {
    const [input, setInput] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function submit() {
        const t = input.trim();
        if (!t || submitting) return;
        setSubmitting(true);
        try {
            await postJson('/api/heartbeat', {student_name: t, create: true});
            localStorage.setItem('student_name', t);
            onSuccess(t);
        } catch {
            onError();
        } finally {
            setSubmitting(false);
        }
    }

    return h('div', {className: 'name-modal-backdrop'},
        h('div', {className: 'name-modal'},
            h('h2', null, 'Введіть ваше ім’я'),
            h('input', {
                type: 'text',
                value: input,
                autoFocus: true,
                onInput: e => setInput(e.target.value),
                onKeyDown: e => {if (e.key === 'Enter') submit();},
                placeholder: 'Ім’я та прізвище'
            }),
            h('button', {type: 'button', disabled: submitting, onClick: submit}, submitting ? '...' : 'Почати')
        )
    );
}
