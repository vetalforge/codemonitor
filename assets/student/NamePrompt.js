import {useState} from "https://esm.sh/react@18.2.0";
import {getOrCreateStudentToken, h, postJson} from "../api.js";

export function NamePrompt({onSuccess, onError}) {
    const [nameInput, setNameInput] = useState('');
    const [classCodeInput, setClassCodeInput] = useState('');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function submit() {
        const name = nameInput.trim();
        const classCode = classCodeInput.trim().toUpperCase();
        if (!name || submitting) return;
        setSubmitting(true);
        setError('');
        try {
            const studentToken = getOrCreateStudentToken();
            const res = await postJson('/api/heartbeat', {
                student_token: studentToken,
                student_name: name,
                class_code: classCode,
                create: true
            });
            localStorage.setItem('student_name', name);
            onSuccess({
                name,
                token: studentToken,
                classInfo: res.class_id ? {
                    id: res.class_id,
                    name: res.class_name,
                    code: res.class_code
                } : null
            });
        } catch (err) {
            if (err?.data?.error === 'class_not_found') {
                setError('Клас із таким кодом не знайдено. Перевірте код або залиште поле порожнім.');
            } else {
                setError('Помилка з’єднання із сервером');
                onError?.();
            }
        } finally {
            setSubmitting(false);
        }
    }

    return h('div', {className: 'name-modal-backdrop'},
        h('div', {className: 'name-modal'},
            h('h2', null, 'Введіть ваше ім’я'),
            h('input', {
                type: 'text',
                value: nameInput,
                autoFocus: true,
                onInput: e => setNameInput(e.target.value),
                onKeyDown: e => {if (e.key === 'Enter') submit();},
                placeholder: 'Ім’я та прізвище'
            }),
            h('label', {className: 'modal-field-label'}, 'Приєднатися до класу (необов’язково)'),
            h('input', {
                type: 'text',
                value: classCodeInput,
                onInput: e => setClassCodeInput(e.target.value.toUpperCase()),
                onKeyDown: e => {if (e.key === 'Enter') submit();},
                placeholder: 'Код класу (напр. K7M9P2)',
                maxLength: 12
            }),
            error && h('div', {className: 'auth-error'}, error),
            h('button', {type: 'button', disabled: submitting || !nameInput.trim(), onClick: submit},
                submitting ? '...' : 'Почати')
        )
    );
}
