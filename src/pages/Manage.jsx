import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../data/index.js';
import { useApp } from '../lib/app.js';
import { ROLE_LABEL, UNITS, phoneMask, phoneValid } from '../lib/format.js';
import { useForm } from '../lib/useForm.js';
import { toggleTheme } from '../components/Shell.jsx';
import { Badge, Empty, Field, ListSkeleton, LoadError, Modal, useAsync, useDelayed, useToast } from '../components/ui.jsx';

/* Moradores */
export function Residents() {
  const { user } = useApp();
  const edit = user.role !== 'porteiro';
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  const list = useAsync(() => api.residents(), []);
  const skel = useDelayed(list.loading);
  const rows = (list.data ?? []).filter((r) => `${r.name} ${r.apt}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="row"><h1 className="grow">Moradores</h1>{edit && <button className="btn" onClick={() => setModal({})}>Novo morador</button>}</div>
      <label className="field"><span className="lbl">Buscar moradores</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou apartamento" /></label>
      <section className="card flush">
        {list.loading ? (skel ? <ListSkeleton /> : null) : list.error ? <LoadError error={list.error} onRetry={list.reload} /> : rows.length === 0 ? (
          <Empty title={q ? 'Nenhum morador encontrado' : 'Nenhum morador cadastrado'} text={q ? undefined : 'Cadastre os moradores para poder registrar encomendas e enviar avisos.'}>{q ? <button className="btn sec" onClick={() => setQ('')}>Limpar busca</button> : edit && <button className="btn" onClick={() => setModal({})}>Cadastrar morador</button>}</Empty>
        ) : <div className="list">{rows.map((r) => (
          <div className="item" style={{ gridTemplateColumns: '1fr auto' }} key={r.id}>
            <div><div className="t">{r.name}</div><div className="small muted">Apto {r.apt} · {r.phone ? phoneMask(r.phone) : 'sem WhatsApp'}</div></div>
            <div className="row">{!r.active && <Badge>Inativo</Badge>}{edit && <button className="btn sec sm" onClick={() => setModal(r)}>Editar</button>}</div>
          </div>))}</div>}
      </section>
      {modal && <ResidentForm r={modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); list.reload(); }} />}
    </>
  );
}
function ResidentForm({ r, onClose, onSaved }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const f = useForm({ name: r.name ?? '', apt: r.apt ?? '', phone: phoneMask(r.phone), active: r.active ?? true }, (v) => ({
    ...(v.name.trim() ? {} : { name: 'Informe o nome completo.' }), ...(v.apt ? {} : { apt: 'Escolha o apartamento.' }), ...(phoneValid(v.phone) ? {} : { phone: 'Use DDD + número, como (79) 99999-0000.' }),
  }));
  const go = f.submit(async (v) => {
    setBusy(true);
    try { await api.saveResident({ id: r.id, ...v }); toast('Morador salvo.'); onSaved(); } catch (e) { toast(e.message, 'err'); setBusy(false); }
  });
  return (
    <Modal title={r.id ? 'Editar morador' : 'Novo morador'} onClose={onClose}>
      <form className="stack" onSubmit={go} noValidate>
        <Field label="Nome completo" error={f.shown('name')}><input {...f.props('name')} maxLength={150} /></Field>
        <Field label="Apartamento" error={f.shown('apt')}><select {...f.props('apt')}><option value="">Selecione</option>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field>
        <Field label="WhatsApp (opcional)" error={f.shown('phone')} hint="Sem WhatsApp, o morador não recebe aviso."><input {...f.props('phone')} onChange={(e) => f.set('phone', phoneMask(e.target.value))} inputMode="tel" placeholder="(79) 99999-0000" /></Field>
        <label className="row"><input type="checkbox" checked={f.values.active} onChange={(e) => f.set('active', e.target.checked)} style={{ width: 22, height: 22 }} /> Morador ativo</label>
        <button className="btn" disabled={busy}>{busy ? 'Salvando…' : 'Salvar morador'}</button>
      </form>
    </Modal>
  );
}

/* Unidades */
export function Units() {
  const res = useAsync(() => Promise.all([api.residents(), api.pendingByUnit()]), []);
  const skel = useDelayed(res.loading);
  const nav = useNavigate();
  if (res.loading) return <><h1>Unidades</h1>{skel && <div className="card flush"><ListSkeleton /></div>}</>;
  if (res.error) return <><h1>Unidades</h1><LoadError error={res.error} onRetry={res.reload} /></>;
  const [residents, pend] = res.data;
  const por = (andar) => UNITS.filter((u) => Math.floor(Number(u) / 100) === andar);
  return (
    <>
      <h1>Unidades</h1>
      <p className="muted">48 apartamentos: 12 andares com 4 apartamentos cada.</p>
      {Array.from({ length: 12 }, (_, i) => i + 1).map((a) => (
        <section key={a} className="stack-s"><h3>{a}º andar</h3>
          <div className="units">{por(a).map((u) => {
            const m = residents.filter((r) => r.apt === u && r.active).length;
            return <button key={u} className={`unit ${pend[u] ? 'has' : ''}`} style={{ textAlign: 'left', font: 'inherit', cursor: pend[u] ? 'pointer' : 'default', color: 'inherit' }} onClick={() => pend[u] && nav('/encomendas')}>
              <b>{u}</b><span className="small muted">{m} morador(es)</span><span className="small">{pend[u] ? `${pend[u]} aguardando retirada` : 'Nenhum item pendente'}</span></button>;
          })}</div></section>
      ))}
    </>
  );
}

/* Usuários */
export function Users() {
  const { user } = useApp();
  const [modal, setModal] = useState(null);
  const list = useAsync(() => api.users(), []);
  const skel = useDelayed(list.loading);
  return (
    <>
      <div className="row"><h1 className="grow">Usuários e permissões</h1><button className="btn" onClick={() => setModal({})}>Novo usuário</button></div>
      {user.role === 'sindico' && <p className="small muted">O síndico gerencia apenas porteiros.</p>}
      <section className="card flush">
        {list.loading ? (skel ? <ListSkeleton /> : null) : list.error ? <LoadError error={list.error} onRetry={list.reload} /> : list.data.length === 0 ? <Empty title="Nenhum usuário" text="Cadastre os porteiros para que cada um use a própria conta." /> :
          <div className="list">{list.data.map((u) => (
            <div className="item" style={{ gridTemplateColumns: '1fr auto' }} key={u.id}>
              <div><div className="t">{u.name}</div><div className="small muted">{ROLE_LABEL[u.role]} · {u.username ? `@${u.username}` : u.email || 'sem usuário'}{u.email && u.username ? ` · ${u.email}` : ''}</div></div>
              <div className="row">{!u.active && <Badge>Inativo</Badge>}{(user.role === 'admin_master' || u.role === 'porteiro') && u.id !== user.id && <button className="btn sec sm" onClick={() => setModal(u)}>Editar</button>}</div>
            </div>))}</div>}
      </section>
      {modal && <UserForm u={modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); list.reload(); }} />}
    </>
  );
}
function UserForm({ u, onClose, onSaved }) {
  const { user } = useApp();
  const toast = useToast();
  const isNew = !u.id;
  const [busy, setBusy] = useState(false);
  const f = useForm({ name: u.name ?? '', username: u.username ?? '', email: u.email ?? '', role: u.role ?? 'porteiro', active: u.active ?? true, password: '' }, (v) => ({
    ...(v.name.trim() ? {} : { name: 'Informe o nome completo.' }),
    ...(/^[a-z0-9._-]{3,30}$/.test(v.username) ? {} : { username: 'Use 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado.' }),
    ...(!v.email || /^\S+@\S+\.\S+$/.test(v.email) ? {} : { email: 'Use um e-mail como nome@dominio.com.' }),
    ...((isNew || v.password) && v.password.length < 8 ? { password: 'Use uma senha com 8 caracteres ou mais.' } : {}),
  }));
  const go = f.submit(async (v) => {
    setBusy(true);
    try { await api.saveUser({ id: u.id, isNew, ...v, name: v.name.trim(), email: v.email.trim().toLowerCase() }); toast('Usuário salvo.'); onSaved(); } catch (e) { toast(e.message, 'err'); setBusy(false); }
  });
  return (
    <Modal title={isNew ? 'Novo usuário' : 'Editar usuário'} onClose={onClose}>
      <form className="stack" onSubmit={go} noValidate>
        <Field label="Nome completo" error={f.shown('name')}><input {...f.props('name')} maxLength={150} /></Field>
        <Field label="Nome de usuário" error={f.shown('username')} hint="Usado para entrar, no lugar do e-mail."><input {...f.props('username')} autoCapitalize="none" onChange={(e) => f.set('username', e.target.value.toLowerCase())} /></Field>
        <Field label="E-mail (opcional)" error={f.shown('email')} hint="Opcional. Pode entrar só com o nome de usuário."><input {...f.props('email')} type="email" disabled={!isNew} /></Field>
        <Field label="Perfil"><select {...f.props('role')} disabled={user.role === 'sindico'}>{Object.entries(ROLE_LABEL).filter(([k]) => user.role === 'admin_master' || k === 'porteiro').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={isNew ? 'Senha provisória' : 'Nova senha (opcional)'} error={f.shown('password')} hint={isNew ? 'A pessoa troca depois em Configurações.' : 'Preencha só para redefinir a senha desta pessoa.'}><input {...f.props('password')} type="password" autoComplete="new-password" /></Field>
        <label className="row"><input type="checkbox" checked={f.values.active} onChange={(e) => f.set('active', e.target.checked)} style={{ width: 22, height: 22 }} /> Conta ativa</label>
        <button className="btn" disabled={busy}>{busy ? 'Salvando…' : 'Salvar usuário'}</button>
      </form>
    </Modal>
  );
}

/* Relatórios */
export function Reports() {
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const [f, setF] = useState({ start: new Date(Date.now() - 7 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), end: hoje, apt: '', status: 'all' });
  const r = useAsync(() => api.parcelPage({ ...f, limit: 1, offset: 0 }), [f.start, f.end, f.apt, f.status]);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const s = r.data?.summary;
  return (
    <>
      <h1>Relatórios</h1>
      <div className="card"><div className="filters" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label className="field"><span className="lbl">Data inicial</span><input type="date" value={f.start} onChange={(e) => set('start', e.target.value)} /></label>
        <label className="field"><span className="lbl">Data final</span><input type="date" value={f.end} onChange={(e) => set('end', e.target.value)} /></label>
        <label className="field"><span className="lbl">Apartamento</span><select value={f.apt} onChange={(e) => set('apt', e.target.value)}><option value="">Todos</option>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
        <label className="field"><span className="lbl">Status</span><select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="all">Todos</option><option value="pending">Aguardando retirada</option><option value="done">Retirado</option><option value="cancelled">Cancelado</option></select></label>
      </div></div>
      {r.error ? <LoadError error={r.error} onRetry={r.reload} /> : r.data && r.data.count === 0 ? <Empty title="Nenhum registro para os filtros selecionados" text="Mude o período ou limpe os filtros." /> : (
        <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }} aria-busy={r.loading}>
          {[['Recebidos no período', r.data?.count], ['Aguardando retirada', s?.pending], ['Retirados', s?.done], ['Cancelados', s?.cancelled]].map(([l, n]) => (
            <div className="card kpi" key={l}><div className="n">{r.loading ? '…' : n ?? 0}</div><div className="small muted">{l}</div></div>))}
        </div>)}
    </>
  );
}

/* Configurações */
export function Settings() {
  const { user, signature, setSignature, showUpdate } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const master = user.role === 'admin_master';
  const [v, setV] = useState(signature);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (!v.trim()) return toast('Informe o texto da assinatura.', 'err');
    setBusy(true);
    try { await api.saveSignature(v.trim()); setSignature(v.trim()); toast('Assinatura salva.'); } catch (er) { toast(er.message, 'err'); }
    setBusy(false);
  };
  return (
    <>
      <h1>Configurações</h1>
      <section className="card stack-s"><h2>Tema</h2><p className="small muted">Acompanha o dispositivo até você escolher.</p><div><button className="btn sec" onClick={toggleTheme}>Alternar tema claro/escuro</button></div></section>
      <PasswordCard />
      {master && <WhatsAppCard />}
      <section className="card stack-s"><h2>Assinatura EFCsys</h2>
        {master ? (
          <form className="stack-s" onSubmit={save}><Field label="Assinatura exibida" hint="Padrão: by: efcsys. Vazio volta ao texto: Desenvolvido por EFCsys • Todos os direitos reservados."><input value={v} onChange={(e) => setV(e.target.value)} maxLength={150} /></Field><div><button className="btn" disabled={busy}>Salvar assinatura</button></div></form>
        ) : <p className="small">Exibida atualmente: <b>{signature}</b>. Somente o Administrador Master pode alterar.</p>}
      </section>
      <section className="card stack-s"><h2>Versão</h2><p className="small muted">v{__APP_VERSION__}</p></section>
      {api.demo && <section className="card stack-s"><h2>Telas do sistema (só no preview)</h2><p className="small muted">Para revisar o visual das telas que só aparecem em situações especiais.</p>
        <div className="row"><button className="btn sec" onClick={() => nav('/pagina-que-nao-existe')}>Ver tela 404</button><button className="btn sec" onClick={() => nav('/previa-erro')}>Ver tela de erro</button><button className="btn sec" onClick={() => nav('/previa-offline')}>Ver tela offline</button><button className="btn sec" onClick={showUpdate}>Ver aviso de atualização</button></div></section>}
    </>
  );
}

function PasswordCard() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const f = useForm({ current: '', next: '' }, (v) => ({ ...(v.current ? {} : { current: 'Informe a senha atual.' }), ...(v.next.length >= 8 ? {} : { next: 'Use uma senha com 8 caracteres ou mais.' }) }));
  const go = f.submit(async (v) => {
    setBusy(true);
    try { await api.changePassword(v.current, v.next); toast('Senha alterada.'); f.reset(); } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  });
  return (
    <section className="card"><form className="stack-s" onSubmit={go} noValidate><h2>Minha senha</h2>
      <Field label="Senha atual" error={f.shown('current')}><input {...f.props('current')} type="password" autoComplete="current-password" /></Field>
      <Field label="Nova senha" error={f.shown('next')}><input {...f.props('next')} type="password" autoComplete="new-password" /></Field>
      <div><button className="btn" disabled={busy}>{busy ? 'Salvando…' : 'Alterar senha'}</button></div></form></section>
  );
}

const WA = { conectado: ['Conectado', 'ok'], aguardando_qr: ['Aguardando leitura do QR Code', 'warn'], desconectado: ['Desconectado', 'err'] };
function WhatsAppCard() {
  const [s, setS] = useState(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    const ler = () => api.whatsapp().then((d) => vivo && (setS(d), setErro(''))).catch(() => vivo && setErro('Não foi possível ler o estado do WhatsApp.'));
    ler(); const t = setInterval(ler, 4000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  const [rotulo, tom] = WA[s?.status] ?? ['Carregando…', ''];
  return (
    <section className="card stack-s"><h2>WhatsApp</h2>
      {erro ? <p className="small" role="alert">{erro}</p> : (
        <>
          <p className="row"><Badge cls={tom}>{rotulo}</Badge>{s?.phone && <span className="small muted">Número {s.phone}</span>}</p>
          {s?.status === 'aguardando_qr' && (s.qr
            ? <><img src={s.qr} alt="QR Code para conectar o WhatsApp" width="260" height="260" style={{ background: '#fff', padding: 8, borderRadius: 12, border: '1px solid var(--border)' }} /><p className="small muted">No celular: WhatsApp &gt; Aparelhos conectados &gt; Conectar um aparelho. O código troca sozinho a cada poucos segundos.</p></>
            : <p className="small muted">{api.demo ? 'No sistema real, o QR Code aparece aqui.' : 'Aguardando o bot gerar o QR Code. Confirme que o app do bot (portaria-bot) está rodando na Shard.'}</p>)}
          {s && <p className="small muted">Fila: {['pendente', 'processando', 'enviado', 'falhou'].map((k) => `${s.fila?.[k] ?? 0} ${k === 'pendente' ? 'pendentes' : k === 'processando' ? 'em envio' : k === 'enviado' ? 'enviados' : 'com falha'}`).join(' · ')}</p>}
        </>
      )}
    </section>
  );
}
