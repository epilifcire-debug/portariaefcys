import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../data/index.js';
import { useForm } from '../lib/useForm.js';
import logo from '../assets/logo.png';
import { Assinatura, Field, useToast } from '../components/ui.jsx';

export default function ResetPassword() {
  const nav = useNavigate(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const f = useForm({ pw: '', pw2: '' }, (v) => ({ ...(v.pw.length >= 8 ? {} : { pw: 'Use pelo menos 8 caracteres.' }), ...(v.pw === v.pw2 ? {} : { pw2: 'As senhas não são iguais.' }) }));
  const go = f.submit(async (v) => {
    setBusy(true); setError('');
    try { await api.setPassword(v.pw); toast('Senha definida.'); nav('/', { replace: true }); }
    catch (e) { setError(e.message || 'O link expirou. Peça um novo.'); setBusy(false); }
  });
  return (
    <div className="login"><div className="card">
      <img className="logo" src={logo} alt="Portaria EFCSYS" /><h1>Definir senha</h1>
      <form className="stack" onSubmit={go} noValidate>
        <Field label="Nova senha" error={f.shown('pw')}><input {...f.props('pw')} type="password" autoComplete="new-password" /></Field>
        <Field label="Confirmar senha" error={f.shown('pw2')}><input {...f.props('pw2')} type="password" autoComplete="new-password" /></Field>
        {error && <p role="alert" className="field"><span className="err">{error}</span></p>}
        <button className="btn" disabled={busy}>{busy ? 'Salvando…' : 'Salvar senha'}</button>
      </form><Assinatura />
    </div></div>
  );
}
