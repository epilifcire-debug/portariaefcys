import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../data/index.js';
import { useApp } from '../lib/app.js';
import { UNITS, mensagemAviso, newId, notifInfo } from '../lib/format.js';
import { useForm } from '../lib/useForm.js';
import { Badge, Field, LoadError, useAsync, useToast } from '../components/ui.jsx';
import { ErrorScreen } from '../components/System.jsx';

const VAZIO = { type: 'Encomenda', description: '', sender: '', apt: '', residentId: '', tracking: '', notes: '' };

export default function NewReceiving() {
  const { user, setPending } = useApp();
  const toast = useToast();
  const [mode, setMode] = useState('photo');
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(newId());
  const res = useAsync(() => api.residents(), []);
  const f = useForm(VAZIO, (v) => ({
    ...(v.description.trim() ? {} : { description: 'Descreva o item (ex.: caixa média).' }),
    ...(v.sender.trim() ? {} : { sender: 'Informe o remetente ou quem deixou.' }),
    ...(v.apt ? {} : { apt: 'Escolha o apartamento.' }),
    ...(v.residentId ? {} : { residentId: 'Escolha o destinatário.' }),
  }));
  if (user.role === 'sindico') return <ErrorScreen kind="acesso" inline />;
  const moradores = (res.data ?? []).filter((r) => r.active && r.apt === f.values.apt);
  const sel = moradores.find((r) => r.id === f.values.residentId);
  const pickPhoto = async (file) => {
    if (!file) return;
    setPhoto(file); setPreview(URL.createObjectURL(file));
    const guess = await api.extractLabel(file).catch(() => null); // leitura por IA ainda não integrada: devolve null
    if (guess) { f.set('sender', guess.sender || f.values.sender); f.set('tracking', guess.tracking || f.values.tracking); }
  };
  const go = f.submit(async (v) => {
    if (mode === 'photo' && !photo) return toast('Tire ou envie a foto da etiqueta.', 'err');
    setBusy(true);
    try {
      const r = await api.registerParcel({ ...v, requestId: requestId.current, description: v.description.trim(), sender: v.sender.trim(), tracking: v.tracking.trim(), photoFile: photo });
      setDone(r); api.stats().then((s) => setPending(s.pending)).catch(() => {});
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  });
  const again = () => { f.reset(); setPhoto(null); setPreview(''); setDone(null); requestId.current = newId(); };

  if (done) {
    const n = notifInfo({ phone: sel?.phone, message: 'x', notification: done.notification });
    return (
      <><h1>Novo recebimento</h1>
        <div className="etiqueta"><div className="cab"><b>Recebimento registrado</b></div><div className="corpo">
          <div className="campo"><span>Protocolo</span><b>{done.protocol}</b></div>
          <div className="campo"><span>Aviso no WhatsApp</span><span>{sel?.phone ? <Badge cls={n.cls}>{n.label}</Badge> : <Badge>Sem WhatsApp cadastrado</Badge>}</span></div>
          <p className="small muted">{sel?.phone ? 'Se o aviso falhar, o recebimento continua válido e o reenvio pode ser pedido nos detalhes do item.' : 'Este morador não tem WhatsApp cadastrado; o aviso não será enviado.'}</p>
          <div className="row"><button className="btn" onClick={again}>Registrar outro</button><Link className="btn sec" to="/encomendas">Ver encomendas</Link></div></div></div></>
    );
  }
  return (
    <>
      <h1>Novo recebimento</h1>
      <div className="row"><button className={`btn ${mode === 'photo' ? '' : 'sec'}`} onClick={() => setMode('photo')} aria-pressed={mode === 'photo'}>Por foto da etiqueta</button><button className={`btn ${mode === 'manual' ? '' : 'sec'}`} onClick={() => setMode('manual')} aria-pressed={mode === 'manual'}>Cadastro manual</button></div>
      {res.error ? <LoadError error={res.error} onRetry={res.reload} /> : (
        <form className="card stack" onSubmit={go} noValidate>
          {mode === 'photo' && (
            <div className="stack-s">
              <p className="card small" style={{ background: 'var(--highlight)' }}>A leitura automática da etiqueta por IA ainda não está integrada. Tire a foto e confira e preencha os dados abaixo antes de confirmar.</p>
              <Field label="Foto da etiqueta" hint="Câmera do celular ou arquivo PNG, JPEG ou WebP."><input type="file" accept="image/*" capture="environment" onChange={(e) => pickPhoto(e.target.files[0])} /></Field>
              {preview && <img src={preview} alt="Etiqueta fotografada" style={{ maxWidth: 260, borderRadius: 12, border: '1px solid var(--border)' }} />}
            </div>
          )}
          <Field label="Tipo de recebimento"><select {...f.props('type')}><option>Encomenda</option><option>Item deixado por morador</option></select></Field>
          <Field label="Descrição do item" error={f.shown('description')}><input {...f.props('description')} maxLength={500} /></Field>
          <Field label="Remetente ou quem deixou" error={f.shown('sender')}><input {...f.props('sender')} maxLength={200} /></Field>
          <div className="row">
            <div className="grow"><Field label="Apartamento" error={f.shown('apt')}><select {...f.props('apt')} onChange={(e) => { f.set('apt', e.target.value); f.set('residentId', ''); }}><option value="">Selecione</option>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field></div>
            <div className="grow"><Field label="Destinatário" error={f.shown('residentId')} hint={f.values.apt && !res.loading && moradores.length === 0 ? 'Nenhum morador ativo nesta unidade. Peça ao síndico para cadastrar.' : undefined}><select {...f.props('residentId')} disabled={!f.values.apt}><option value="">{f.values.apt ? 'Selecione o morador' : 'Escolha o apartamento primeiro'}</option>{moradores.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field></div>
          </div>
          <Field label="Rastreamento (opcional)"><input {...f.props('tracking')} maxLength={100} /></Field>
          <Field label="Observações (opcional)"><textarea {...f.props('notes')} maxLength={2000} /></Field>
          {mode === 'manual' && <Field label="Foto (opcional)"><input type="file" accept="image/*" capture="environment" onChange={(e) => pickPhoto(e.target.files[0])} /></Field>}
          {sel && <div className="card small"><b>Aviso que será enviado no WhatsApp</b><p className="muted" style={{ marginTop: 4 }}>{sel.phone ? mensagemAviso(f.values.type, sel.name, sel.apt) : 'Sem WhatsApp cadastrado: nenhum aviso será enviado.'}</p>{api.demo && <p className="meta">Nenhuma mensagem é enviada neste momento do preview.</p>}</div>}
          <button className="btn" disabled={busy}>{busy ? 'Registrando…' : 'Confirmar recebimento'}</button>
        </form>
      )}
    </>
  );
}
