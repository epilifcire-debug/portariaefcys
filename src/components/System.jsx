import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import logo from '../assets/logo-simbolo.png';
import { Assinatura } from './ui.jsx';

// Telas de sistema com a etiqueta de encomenda (o elemento da marca): 404, erro, offline, sem acesso.
const KINDS = {
  404: { codigo: '404', titulo: 'Encomenda não localizada', texto: 'Esta página não existe ou mudou de lugar. Volte ao início para continuar.', status: 'Página não encontrada' },
  erro: { codigo: '500', titulo: 'Algo travou na portaria', texto: 'Não foi possível carregar esta tela. Tente novamente; se continuar, avise o suporte.', status: 'Falha ao carregar' },
  offline: { codigo: '···', titulo: 'Sem conexão', texto: 'Verifique o Wi-Fi ou os dados do celular. Assim que a conexão voltar, tente novamente.', status: 'Offline' },
  acesso: { codigo: '403', titulo: 'Acesso não disponível para este perfil', texto: 'Esta área é de gestão. Peça ao síndico ou ao administrador se precisar dela.', status: 'Sem permissão' },
};

export function ErrorScreen({ kind = 404, detail, onRetry, inline }) {
  const k = KINDS[kind];
  const body = (
    <div className="etiqueta">
      <div className="cab"><img src={logo} alt="" /><b>Portaria EFCSYS</b></div>
      <div className="corpo">
        <div className="codigo" aria-hidden="true">{k.codigo}</div>
        <h1>{k.titulo}</h1>
        <p className="muted">{k.texto}</p>
        <div className="picote" aria-hidden="true" />
        <div className="campo"><span>Destino</span><span>{typeof location !== 'undefined' ? (__PREVIEW__ ? location.hash.slice(1) || '/' : location.pathname) : '/'}</span></div>
        <div className="campo"><span>Situação</span><span>{k.status}</span></div>
        <div className="barras" aria-hidden="true" />
        <div className="row">
          {onRetry ? <button className="btn" onClick={onRetry}>Tentar novamente</button> : null}
          <Link className={`btn ${onRetry ? 'sec' : ''}`} to="/">Voltar ao início</Link>
        </div>
        {detail ? <details><summary>Detalhes para o suporte</summary><pre>{String(detail)}</pre></details> : null}
        <Assinatura />
      </div>
    </div>
  );
  return inline ? body : <div className="sys">{body}</div>;
}

/* Página de atualização: aparece quando há versão nova do PWA; nunca recarrega sozinha. */
export function UpdatePrompt({ onUpdate, onLater }) {
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch('/version.json', { cache: 'no-store' }).then((r) => r.json()).then((j) => setNext(j.version)).catch(() => {}); }, []);
  return (
    <div className="update" role="alertdialog" aria-labelledby="up-t">
      <div className="row"><img src={logo} alt="" width="36" height="36" /><div><b id="up-t">Nova versão disponível</b><p className="meta">v{__APP_VERSION__} → {next ? `v${next}` : 'nova versão'}</p></div></div>
      <p className="small muted">Salve o que estiver fazendo e atualize. Seus dados continuam no servidor.</p>
      <div className="row">
        <button className="btn grow" disabled={busy} onClick={() => { setBusy(true); onUpdate(); }}>{busy ? 'Atualizando…' : 'Atualizar agora'}</button>
        <button className="btn sec" disabled={busy} onClick={onLater}>Depois</button>
      </div>
    </div>
  );
}
