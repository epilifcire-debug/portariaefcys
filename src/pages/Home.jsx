import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../data/index.js';
import { useApp } from '../lib/app.js';
import { CollectionModal, ParcelDetail, ParcelRow, ReceiptModal } from '../components/Parcel.jsx';
import { Empty, ListSkeleton, LoadError, useAsync, useDelayed } from '../components/ui.jsx';

export default function Home() {
  const { user, setPending } = useApp();
  const canAct = user.role !== 'sindico';
  const [tick, setTick] = useState(0);
  const [modal, setModal] = useState(null); // {k:'collect'|'detail'|'receipt', ...}
  const stats = useAsync(async () => { const s = await api.stats(); setPending(s.pending); return s; }, [tick]);
  const recent = useAsync(() => api.parcelPage({ limit: 5, status: 'pending' }), [tick]);
  const skel = useDelayed(recent.loading);
  const done = () => { setModal(null); setTick((t) => t + 1); };
  const kp = stats.data;
  return (
    <>
      <h1>Visão geral</h1>
      <div className="kpis" aria-busy={stats.loading}>
        {[['Aguardando retirada', kp?.pending], ['Recebidos hoje', kp?.receivedToday], ['Retirados hoje', kp?.withdrawnToday]].map(([l, n]) => (
          <div className="card kpi" key={l}><div className="n">{stats.loading ? <span className="sk sk-t" style={{ display: 'block', width: 40, height: 32 }} /> : n ?? 0}</div><div className="small muted">{l}</div></div>
        ))}
      </div>
      {canAct && <div className="row"><Link className="btn" to="/novo-recebimento">Novo recebimento</Link><Link className="btn sec" to="/encomendas">Registrar retirada</Link></div>}
      <section className="card flush" aria-busy={recent.loading}>
        <div style={{ padding: '14px 16px' }}><h2>Aguardando retirada</h2></div>
        {recent.loading ? (skel ? <ListSkeleton rows={3} /> : null) : recent.error ? <LoadError error={recent.error} onRetry={recent.reload} /> :
          recent.data.rows.length === 0 ? <Empty title="Nada aguardando retirada" text="Quando uma encomenda chegar, ela aparece aqui para ser retirada.">{canAct && <Link className="btn" to="/novo-recebimento">Registrar recebimento</Link>}</Empty> :
            <div className="list">{recent.data.rows.map((p) => <ParcelRow key={p.id} p={p} onOpen={() => setModal({ k: 'detail', p })} onWithdraw={canAct ? () => setModal({ k: 'collect', items: [p] }) : undefined} />)}</div>}
      </section>
      {modal?.k === 'detail' && <ParcelDetail p={modal.p} canAct={canAct} onClose={() => setModal(null)} onChanged={done} onReceipt={(id) => setModal({ k: 'receipt', id })} />}
      {modal?.k === 'collect' && <CollectionModal items={modal.items} onClose={() => setModal(null)} onDone={(id) => { setTick((t) => t + 1); setModal({ k: 'receipt', id }); }} />}
      {modal?.k === 'receipt' && <ReceiptModal id={modal.id} onClose={done} />}
    </>
  );
}
