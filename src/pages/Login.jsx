import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../data/index.js';
import { transicaoTela, transicaoTroca } from '../lib/transicoes-login.js';
import { useApp } from '../lib/app.js';
import { useForm } from '../lib/useForm.js';
import logo from '../assets/logo.png';
import { Assinatura, Field } from '../components/ui.jsx';

const TIPO = 'persiana'; // transição de login deste app (registrada na tabela "Quem usa qual" do efcsys-skills)
const cores = () => { const s = getComputedStyle(document.documentElement); return { corpo: s.getPropertyValue('--transicao').trim(), borda: s.getPropertyValue('--transicao-borda').trim() }; };

export default function Login() {
  const { user, setUser } = useApp();
  const nav = useNavigate();
  const card = useRef(null);
  const [mode, setMode] = useState('login'); // login | reset
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const entrando = useRef(false);

  const fl = useForm({ id: '', pw: '' }, (v) => ({ ...(v.id.trim() ? {} : { id: 'Informe seu usuário ou e-mail.' }), ...(v.pw ? {} : { pw: 'Informe sua senha.' }) }));
  const fr = useForm({ email: '' }, (v) => (/^\S+@\S+\.\S+$/.test(v.email.trim()) ? {} : { email: 'Use um e-mail como nome@dominio.com.' }));

  useEffect(() => { card.current?.querySelector('input,button.btn')?.focus(); }, [mode]);

  const trocar = (m) => { setError(''); setInfo(''); transicaoTroca(card.current, { tipo: TIPO, onMeio: () => setMode(m) }); };
  const entrarNoPainel = (u) => transicaoTela(TIPO, () => { setUser(u); nav('/', { replace: true }); }, { cores: cores() });

  const entrar = fl.submit(async (v) => {
    setBusy(true); setError(''); entrando.current = true;
    try { const u = await api.login(v.id.trim(), v.pw); await entrarNoPainel(u); }
    catch (e) { entrando.current = false; setError(e.message); setBusy(false); }
  });
  const recuperar = fr.submit(async (v) => {
    setBusy(true); setError('');
    try { await api.requestReset(v.email.trim()); setInfo('Se o e-mail estiver cadastrado, você receberá as instruções.'); }
    catch { setError('Não foi possível solicitar a recuperação. Tente novamente.'); }
    setBusy(false);
  });
  const demo = async (role) => { setBusy(true); entrando.current = true; const u = await api.demoLogin(role); await entrarNoPainel(u); };

  if (user && !entrando.current) return <Navigate to="/" replace />;
  return (
    <div className="login">
      <div className="card" ref={card}>
        <img className="logo" src={logo} alt="Portaria EFCSYS" />
        <div className="stack-s"><h1>Port Saint John 508</h1><p className="lead">{mode === 'login' ? 'Bem-vindo à portaria. Acesse sua conta.' : 'Informe seu e-mail para receber o link de nova senha.'}</p></div>
        {mode === 'login' ? (
          <form className="stack" onSubmit={entrar} noValidate>
            <Field label="Usuário ou e-mail" error={fl.shown('id')}><input {...fl.props('id')} autoComplete="username" autoCapitalize="none" /></Field>
            <Field label="Senha" error={fl.shown('pw')}>
              <span className="pass" style={{ display: 'block' }}><input {...fl.props('pw')} type={show ? 'text' : 'password'} autoComplete="current-password" style={{ width: '100%' }} /><button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Ocultar' : 'Mostrar'}</button></span>
            </Field>
            {error && <p role="alert" className="field"><span className="err">{error}</span></p>}
            <button className="btn" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
            <button type="button" className="btn sec" onClick={() => trocar('reset')}>Esqueci minha senha</button>
          </form>
        ) : (
          <form className="stack" onSubmit={recuperar} noValidate>
            <Field label="E-mail" error={fr.shown('email')} hint="Quem não tem e-mail cadastrado deve pedir a nova senha ao síndico."><input {...fr.props('email')} type="email" autoComplete="email" /></Field>
            {error && <p role="alert" className="field"><span className="err">{error}</span></p>}
            {info && <p role="status" className="small">{info}</p>}
            <button className="btn" disabled={busy}>Enviar link de recuperação</button>
            <button type="button" className="btn sec" onClick={() => trocar('login')}>Voltar para o login</button>
          </form>
        )}
        {api.demo && mode === 'login' && (
          <div className="demoqk"><p className="meta">Preview: entre com um perfil de demonstração.</p>
            <button className="btn sec" disabled={busy} onClick={() => demo('porteiro')}>Entrar como Porteiro</button>
            <button className="btn sec" disabled={busy} onClick={() => demo('sindico')}>Entrar como Síndico</button>
            <button className="btn sec" disabled={busy} onClick={() => demo('admin_master')}>Entrar como Administrador Master</button></div>
        )}
        <Assinatura />
      </div>
    </div>
  );
}
