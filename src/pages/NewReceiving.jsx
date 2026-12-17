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
  const [lei, setLei] = useState({ s: 'parado' }); // leitor de etiqueta: parado | lendo | ok | ilegivel | erro | desativado
  const lido = useRef({}); // o que a leitura preencheu, para marcar só o que o porteiro ainda não mexeu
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
  const ler = async (file) => {
    setLei({ s: 'lendo' });
    try {
      const g = await api.extractLabel(file);
      if (!g) return setLei({ s: 'desativado' });
      if (!g.legivel) return setLei({ s: 'ilegivel' });
      const novo = {};
      for (const k of ['apt', 'residentId', 'sender', 'tracking', 'description']) {
        const v = g[k], atual = f.values[k];
        if (v && (!atual || atual === lido.current[k])) novo[k] = v; // não sobrescreve o que o porteiro digitou
      }
      if (novo.residentId && (novo.apt ?? f.values.apt) !== g.apt) delete novo.residentId; // morador de outra unidade
      for (const [k, v] of Object.entries(novo)) f.set(k, v);
      lido.current = { ...lido.current, ...novo };
      setLei({ s: 'ok', g });
    } catch (e) { setLei({ s: e.code === 'LEITOR_DESATIVADO' ? 'desativado' : 'erro', msg: e.message }); }
  };
  const pickPhoto = (file) => {
    if (!file) return;
    setPhoto(file); setPreview(URL.createObjectURL(file));
    lido.current = {};
    return mode === 'photo' ? ler(file) : undefined; // no modo manual a foto é só anexo: não gasta leitura
  };
  const conferir = (k) => lei.s === 'ok' && lei.g.doubtful.includes(k) && lido.current[k] === f.values[k];
  const go = f.submit(async (v) => {
    if (mode === 'photo' && !photo) return toast('Tire ou envie a foto da etiqueta.', 'err');
    setBusy(true);
    try {
      const r = await api.registerParcel({ ...v, requestId: requestId.current, description: v.description.trim(), sender: v.sender.trim(), tracking: v.tracking.trim(), photoFile: photo });
      setDone(r); api.stats().then((s) => setPending(s.pending)).catch(() => {});
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  });
  const again = () => { f.reset(); setPhoto(null); setPreview(''); setDone(null); setLei({ s: 'parado' }); lido.current = {}; requestId.current = newId(); };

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
              <Field label="Foto da etiqueta" hint="Enquadre só a etiqueta, com boa luz e sem reflexo. O sistema lê e preenche; você confere antes de confirmar."><input type="file" accept="image/*" capture="environment" onChange={(e) => pickPhoto(e.target.files[0])} /></Field>
              {preview && <img src={preview} alt="Etiqueta fotografada" style={{ maxWidth: 260, borderRadius: 12, border: '1px solid var(--border)' }} />}
              {lei.s !== 'parado' && (
                <div className="card small leitura" role="status" aria-live="polite">
                  {lei.s === 'lendo' && <><b>Lendo a etiqueta…</b><span className="muted">Pode levar alguns segundos.</span></>}
                  {lei.s === 'desativado' && <><b>Leitura automática desativada</b><span>Preencha os dados abaixo olhando a etiqueta.</span></>}
                  {lei.s === 'ilegivel' && <><b>Não consegui ler esta etiqueta</b><span>Tire outra foto com a etiqueta inteira no quadro, sem reflexo e com boa luz, ou preencha abaixo.</span><div><button type="button" className="btn sec" onClick={() => ler(photo)}>Ler de novo</button></div></>}
                  {lei.s === 'erro' && <><b>Leitura indisponível agora</b><span>{lei.msg}</span><div><button type="button" className="btn sec" onClick={() => ler(photo)}>Ler de novo</button></div></>}
                  {lei.s === 'ok' && (
                    <>
                      <b>Li na etiqueta{lei.g.simulado ? ' (simulação do preview)' : ''}</b>
                      <dl>
                        {lei.g.recipient && <><dt>Destinatário</dt><dd>{lei.g.recipient}</dd></>}
                        {lei.g.apt && <><dt>Apartamento</dt><dd>{lei.g.apt}</dd></>}
                        {lei.g.sender && <><dt>Remetente</dt><dd>{lei.g.sender}</dd></>}
                        {lei.g.tracking && <><dt>Rastreamento</dt><dd>{lei.g.tracking}</dd></>}
                      </dl>
                      {lei.g.recipient && !lei.g.residentId && <span>Não encontrei «{lei.g.recipient}» entre os moradores{lei.g.apt ? ` do apto ${lei.g.apt}` : ''}. Escolha o destinatário abaixo.</span>}
                      <span className="muted">Confira os campos marcados antes de confirmar. Nada foi salvo.</span>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          <Field label="Tipo de recebimento"><select {...f.props('type')}><option>Encomenda</option><option>Item deixado por morador</option></select></Field>
          <Field label="Descrição do item" error={f.shown('description')} warn={conferir('description')}><input {...f.props('description')} maxLength={500} /></Field>
          <Field label="Remetente ou quem deixou" error={f.shown('sender')} warn={conferir('sender')}><input {...f.props('sender')} maxLength={200} /></Field>
          <div className="row">
            <div className="grow"><Field label="Apartamento" error={f.shown('apt')} warn={conferir('apt')}><select {...f.props('apt')} onChange={(e) => { f.set('apt', e.target.value); f.set('residentId', ''); }}><option value="">Selecione</option>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field></div>
            <div className="grow"><Field label="Destinatário" error={f.shown('residentId')} warn={conferir('residentId')} hint={f.values.apt && !res.loading && moradores.length === 0 ? 'Nenhum morador ativo nesta unidade. Peça ao síndico para cadastrar.' : undefined}><select {...f.props('residentId')} disabled={!f.values.apt}><option value="">{f.values.apt ? 'Selecione o morador' : 'Escolha o apartamento primeiro'}</option>{moradores.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field></div>
          </div>
          <Field label="Rastreamento (opcional)" warn={conferir('tracking')}><input {...f.props('tracking')} maxLength={100} /></Field>
          <Field label="Observações (opcional)"><textarea {...f.props('notes')} maxLength={2000} /></Field>
          {mode === 'manual' && <Field label="Foto (opcional)"><input type="file" accept="image/*" capture="environment" onChange={(e) => pickPhoto(e.target.files[0])} /></Field>}
          {sel && <div className="card small"><b>Aviso que será enviado no WhatsApp</b><p className="muted" style={{ marginTop: 4 }}>{sel.phone ? mensagemAviso(f.values.type, sel.name, sel.apt) : 'Sem WhatsApp cadastrado: nenhum aviso será enviado.'}</p>{api.demo && <p className="meta">Nenhuma mensagem é enviada neste momento do preview.</p>}</div>}
          <button className="btn" disabled={busy}>{busy ? 'Registrando…' : 'Confirmar recebimento'}</button>
        </form>
      )}
    </>
  );
}
