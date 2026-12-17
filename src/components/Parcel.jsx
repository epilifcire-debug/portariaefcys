import { useRef, useState } from 'react';
import { api } from '../data/index.js';
import { STATUS, fmtDate, newId, notifInfo } from '../lib/format.js';
import { useForm } from '../lib/useForm.js';
import logo from '../assets/logo-simbolo.png';
import { Assinatura, Badge, Field, Modal, SignaturePad, useAsync, useToast } from './ui.jsx';

export function ParcelRow({ p, selectable, checked, disabled, onToggle, onOpen, onWithdraw }) {
  const n = notifInfo(p), s = STATUS[p.status];
  return (
    <div className="item" style={selectable ? undefined : { gridTemplateColumns: '1fr auto' }}>
      {selectable && (
        <label className="chk"><input type="checkbox" checked={checked} disabled={disabled} onChange={onToggle} aria-label={`Selecionar ${p.description}`} /></label>
      )}
      <button className="linkrow" onClick={onOpen} style={{ all: 'unset', cursor: 'pointer', display: 'grid', gap: 2, minHeight: 44 }}>
        <span className="t">{p.description}</span>
        <span className="small muted">Apto {p.apt} · {p.name}</span>
        <span className="protocolo">{p.protocol} · {fmtDate(p.createdAt)}</span>
      </button>
      <div className="st"><Badge cls={s.cls}>{s.label}</Badge><Badge cls={n.cls}>{n.label}</Badge></div>
      {onWithdraw && p.status === 'pending' && <div className="act"><button className="btn sm" onClick={onWithdraw}>Registrar retirada</button></div>}
    </div>
  );
}

export function ParcelDetail({ p, canAct, onClose, onChanged, onReceipt }) {
  const toast = useToast();
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);
  const f = useForm({ reason: '' }, (v) => (v.reason.trim() ? {} : { reason: 'Informe o motivo do cancelamento.' }));
  const n = notifInfo(p), s = STATUS[p.status];
  const run = async (fn, ok) => { setBusy(true); try { await fn(); toast(ok); onChanged(); } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); } };
  const events = [`Recebido por ${p.officer} · ${fmtDate(p.createdAt)}`];
  if (p.status === 'done') events.push('Retirado — veja o comprovante');
  if (p.status === 'cancelled') events.push(`Cancelado: ${p.cancellationReason}`);
  return (
    <Modal title={p.description} onClose={onClose}>
      <div className="row"><Badge cls={s.cls}>{s.label}</Badge><Badge cls={n.cls}>{n.label}</Badge><span className="protocolo">{p.protocol}</span></div>
      {p.photo ? <img src={p.photo} alt="Foto do item" style={{ width: '100%', borderRadius: 12, border: '1px solid var(--border)' }} /> : <p className="small muted">Sem foto.</p>}
      <div className="stack-s small">
        <div><b>Tipo:</b> {p.type}</div>
        <div><b>Destinatário:</b> {p.name} · Apto {p.apt}</div>
        <div><b>Remetente / quem deixou:</b> {p.sender}</div>
        {p.tracking && <div><b>Rastreamento:</b> {p.tracking}</div>}
        {p.notes && <div><b>Observações:</b> {p.notes}</div>}
        <div><b>Porteiro responsável:</b> {p.officer}</div>
      </div>
      {p.message && <div className="card small"><b>Aviso no WhatsApp</b><p className="muted" style={{ marginTop: 4 }}>{p.message}</p></div>}
      {canAct && p.status === 'pending' && p.notification === 'falhou' && p.phone !== '' && (
        <button className="btn sec" disabled={busy} onClick={() => run(() => api.resendNotification(p.id), 'Aviso colocado na fila de reenvio.')}>Reenviar aviso</button>
      )}
      <div><h3>Histórico</h3><ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{events.map((e) => <li key={e}>{e}</li>)}</ul></div>
      {p.receiptId && <button className="btn sec" onClick={() => onReceipt(p.receiptId)}>Ver comprovante</button>}
      {canAct && p.status === 'pending' && (cancelling ? (
        <form className="stack-s" onSubmit={f.submit(({ reason }) => run(() => api.cancelParcel(p.id, reason), 'Registro cancelado.'))} noValidate>
          <Field label="Motivo do cancelamento" error={f.shown('reason')}><textarea {...f.props('reason')} maxLength={1000} /></Field>
          <div className="row"><button className="btn danger" disabled={busy}>Cancelar este registro</button><button type="button" className="btn sec" onClick={() => setCancelling(false)}>Voltar</button></div>
        </form>
      ) : <button className="btn sec" onClick={() => setCancelling(true)}>Cancelar registro…</button>)}
    </Modal>
  );
}

export function CollectionModal({ items, onClose, onDone }) {
  const toast = useToast();
  const pad = useRef(null);
  const requestId = useRef(newId()); // um id por tela: duplo clique não gera duas retiradas
  const [inked, setInked] = useState(false);
  const [busy, setBusy] = useState(false);
  const f = useForm({ third: 'no', receiver: '', authorization: '' }, (v) => ({
    ...(v.receiver.trim() ? {} : { receiver: 'Informe o nome completo de quem retira.' }),
    ...(v.third === 'yes' && !v.authorization.trim() ? { authorization: 'Informe quem autorizou a retirada.' } : {}),
  }));
  const go = f.submit(async (v) => {
    if (!pad.current.valid()) return toast('Desenhe a assinatura para confirmar.', 'err');
    setBusy(true);
    try {
      const id = await api.completeWithdrawal({ requestId: requestId.current, ids: items.map((i) => i.id), receiver: v.receiver.trim(), third: v.third === 'yes', authorization: v.authorization.trim(), signature: pad.current.toDataURL() });
      toast('Retirada registrada.'); onDone(id);
    } catch (e) { toast(e.message, 'err'); setBusy(false); }
  });
  return (
    <Modal title="Registrar retirada" onClose={onClose}>
      <form className="stack" onSubmit={go} noValidate>
        <div className="itens-ret">{items.map((i) => <div key={i.id}><b>{i.description}</b><br /><span className="protocolo">{i.protocol} · Apto {i.apt} · {i.name}</span></div>)}</div>
        <Field label="Quem está retirando?"><select {...f.props('third')}><option value="no">O próprio destinatário</option><option value="yes">Terceiro autorizado</option></select></Field>
        <Field label="Nome completo de quem retira" error={f.shown('receiver')}><input {...f.props('receiver')} autoComplete="off" maxLength={150} /></Field>
        {f.values.third === 'yes' && <Field label="Quem autorizou a retirada?" error={f.shown('authorization')}><input {...f.props('authorization')} maxLength={150} /></Field>}
        <p className="card small" style={{ background: 'var(--highlight)' }}>Confirmo o recebimento dos itens relacionados</p>
        <div className="stack-s"><span className="lbl">Assinatura</span><SignaturePad ref={pad} onInk={setInked} />
          <div className="row"><button type="button" className="btn sec sm" onClick={() => pad.current.clear()}>Limpar e refazer</button>{!inked && <span className="meta">Desenhe a assinatura na área acima.</span>}</div></div>
        <button className="btn" disabled={busy}>{busy ? 'Registrando…' : 'Concluir retirada'}</button>
      </form>
    </Modal>
  );
}

export function ReceiptModal({ id, onClose }) {
  const { data: r, error, loading } = useAsync(() => api.getReceipt(id), [id]);
  return (
    <Modal title="Comprovante de retirada" onClose={onClose}>
      {loading && <p className="muted">Carregando comprovante…</p>}
      {error && <p className="err" style={{ color: 'var(--err)' }}>Não foi possível abrir o comprovante.</p>}
      {r && (
        <div className="etiqueta">
          <div className="cab"><img src={logo} alt="" /><b>Comprovante de retirada</b><span className="selo">RETIRADO</span></div>
          <div className="corpo">
            <div className="itens-ret">{r.items.map((i) => <div key={i.id}><b>{i.description}</b><br /><span className="protocolo">{i.protocol}</span></div>)}</div>
            <div className="picote" aria-hidden="true" />
            <div className="campo"><span>Apartamento</span><span>{r.apt}</span></div>
            <div className="campo"><span>Recebedor</span><span>{r.receiver}{r.third ? ' (terceiro autorizado)' : ' (destinatário)'}</span></div>
            {r.third && <div className="campo"><span>Autorizado por</span><span>{r.authorization}</span></div>}
            <div className="campo"><span>Data e hora</span><span>{fmtDate(r.date)}</span></div>
            <div className="campo"><span>Porteiro</span><span>{r.officer}</span></div>
            {r.signature ? <img className="assin" src={r.signature} alt="Assinatura do recebedor" /> : null}
            <p className="small muted">Confirmo o recebimento dos itens relacionados</p>
            <div className="barras" aria-hidden="true" />
            <Assinatura />
          </div>
        </div>
      )}
      <button className="btn sec" onClick={() => window.print()}>Imprimir</button>
    </Modal>
  );
}
