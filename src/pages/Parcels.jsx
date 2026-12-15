import { useRef, useState } from 'react';
import { api } from '../data/index.js';
import { useApp } from '../lib/app.js';
import { CollectionModal, ParcelDetail, ParcelRow, ReceiptModal } from '../components/Parcel.jsx';
import { Empty, ListSkeleton, LoadError, useAsync, useDelayed } from '../components/ui.jsx';

const LIMIT = 20, VAZIO = { search: '', start: '', end: '', type: 'all', status: 'all' };

export default function Parcels({ history = false }) {
  const { user } = useApp();
  const canAct = user.role !== 'sindico';
  const [f, setF] = useState(VAZIO);
  const [offset, setOffset] = useState(0);
  const [sel, setSel] = useState([]); // itens marcados para retirada (mesma unidade)
  const [modal, setModal] = useState(null);
  const [tick, setTick] = useState(0);
  const [debounced, setDebounced] = useState('');
  const timer = useRef();
  const q = useAsync(() => api.parcelPage({ ...f, search: debounced, offset, limit: LIMIT, history }), [debounced, f.start, f.end, f.type, f.status, offset, history, tick]);
  const skel = useDelayed(q.loading);
  const set = (k, v) => { setF((s) => ({ ...s, [k]: v })); setOffset(0); if (k !== 'search') return; clearTimeout(timer.current); timer.current = setTimeout(() => setDebounced(v), 300); };
  const active = JSON.stringify(f) !== JSON.stringify(VAZIO);
  const rows = q.data?.rows ?? [];
  const apt = sel[0]?.apt;
  const toggle = (p) => setSel((s) => (s.some((x) => x.id === p.id) ? s.filter((x) => x.id !== p.id) : [...s, p]));
  const refresh = () => { setModal(null); setSel([]); setTick((t) => t + 1); };
  const clear = () => { setF(VAZIO); setDebounced(''); setOffset(0); };
  return (
    <>
      <h1>{history ? 'Histórico e comprovantes' : 'Encomendas e itens'}</h1>
      <div className="card"><div className="filters">
        <label className="field"><span className="lbl">Buscar</span><input value={f.search} onChange={(e) => set('search', e.target.value)} placeholder="Nome, apartamento ou protocolo" type="search" /></label>
        <label className="field"><span className="lbl">De</span><input type="date" value={f.start} onChange={(e) => set('start', e.target.value)} /></label>
        <label className="field"><span className="lbl">Até</span><input type="date" value={f.end} onChange={(e) => set('end', e.target.value)} /></label>
        <label className="field"><span className="lbl">Tipo</span><select value={f.type} onChange={(e) => set('type', e.target.value)}><option value="all">Todos</option><option>Encomenda</option><option>Item deixado por morador</option></select></label>
        <label className="field"><span className="lbl">Status</span><select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="all">Todos</option>{!history && <option value="pending">Aguardando retirada</option>}<option value="done">Retirado</option><option value="cancelled">Cancelado</option></select></label>
      </div>{active && <div className="row" style={{ marginTop: 10 }}><span className="small muted">Filtros ativos</span><button className="btn sec sm" onClick={clear}>Limpar filtros</button></div>}</div>
      <section className="card flush" aria-busy={q.loading}>
        {q.loading ? (skel ? <ListSkeleton /> : <div style={{ minHeight: 120 }} />) : q.error ? <LoadError error={q.error} onRetry={q.reload} /> :
          rows.length === 0 ? <Empty title={active ? 'Nenhum item encontrado para estes filtros' : history ? 'Nada no histórico ainda' : 'Nenhuma encomenda registrada'} text={active ? undefined : 'Os registros aparecem aqui assim que a portaria receber o primeiro item.'}>{active && <button className="btn sec" onClick={clear}>Limpar filtros</button>}</Empty> :
            <div className="list">{rows.map((p) => {
              const selectable = canAct && !history && p.status === 'pending';
              return <ParcelRow key={p.id} p={p} selectable={selectable} checked={sel.some((x) => x.id === p.id)} disabled={!!apt && apt !== p.apt} onToggle={() => toggle(p)} onOpen={() => setModal({ k: 'detail', p })} />;
            })}</div>}
        {q.data && q.data.count > LIMIT && (
          <div className="pager"><button className="btn sec sm" disabled={offset === 0} onClick={() => setOffset(offset - LIMIT)}>Anterior</button>
            <span className="small muted">{offset + 1}–{Math.min(offset + LIMIT, q.data.count)} de {q.data.count}</span>
            <button className="btn sec sm" disabled={offset + LIMIT >= q.data.count} onClick={() => setOffset(offset + LIMIT)}>Próxima</button></div>)}
      </section>
      {sel.length > 0 && <div className="card row" style={{ position: 'sticky', bottom: 12, background: 'var(--highlight)' }}><span className="small grow">{sel.length} item(ns) do apartamento {apt}. Só é possível retirar itens da mesma unidade de uma vez.</span><button className="btn" onClick={() => setModal({ k: 'collect', items: sel })}>Registrar retirada</button></div>}
      {modal?.k === 'detail' && <ParcelDetail p={modal.p} canAct={canAct} onClose={() => setModal(null)} onChanged={refresh} onReceipt={(id) => setModal({ k: 'receipt', id })} />}
      {modal?.k === 'collect' && <CollectionModal items={modal.items} onClose={() => setModal(null)} onDone={(id) => { setSel([]); setTick((t) => t + 1); setModal({ k: 'receipt', id }); }} />}
      {modal?.k === 'receipt' && <ReceiptModal id={modal.id} onClose={refresh} />}
    </>
  );
}
