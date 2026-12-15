import { useState } from 'react';

// Valida ao sair de um campo preenchido (campo vazio só acusa erro ao enviar, para o erro não deslocar o toque); o botão nunca fica travado: ao enviar, rola até o primeiro erro.
export function useForm(initial, validate) {
  const [values, setValues] = useState(initial);
  const [touched, setTouched] = useState({});
  const errors = validate(values);
  const set = (k, v) => setValues((s) => ({ ...s, [k]: v }));
  const shown = (k) => (touched[k] ? errors[k] : undefined);
  const props = (k) => ({
    value: values[k] ?? '',
    onChange: (e) => set(k, e.target.value),
    onBlur: () => values[k] && setTouched((t) => ({ ...t, [k]: true })),
    'aria-invalid': shown(k) ? 'true' : undefined,
  });
  const submit = (fn) => (e) => {
    e?.preventDefault();
    if (Object.keys(errors).length) {
      setTouched(Object.fromEntries(Object.keys(values).map((k) => [k, true])));
      setTimeout(() => { const el = document.querySelector('[aria-invalid="true"]'); el?.scrollIntoView({ block: 'center' }); el?.focus(); }, 0);
      return;
    }
    return fn(values);
  };
  return { values, set, props, shown, submit, reset: () => { setValues(initial); setTouched({}); } };
}
