import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../data/index.js';
import { ROLE_LABEL } from '../lib/format.js';
import { useApp } from '../lib/app.js';
import logo from '../assets/logo-simbolo.png';
import { Assinatura, Badge } from './ui.jsx';

const TITLES = { '/': 'Visão geral', '/encomendas': 'Encomendas e itens', '/historico': 'Histórico e comprovantes', '/novo-recebimento': 'Novo recebimento', '/moradores': 'Moradores', '/unidades': 'Unidades', '/usuarios': 'Usuários e permissões', '/relatorios': 'Relatórios', '/configuracoes': 'Configurações' };

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('portaria-tema', next); } catch { /* sem armazenamento: vale só nesta sessão */ }
}
const ThemeButton = () => <button className="iconbtn" onClick={toggleTheme} aria-label="Alternar tema claro/escuro" title="Alternar tema"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" /></svg></button>;

function Nav({ onGo }) {
  const { user, pending } = useApp();
  const manage = user.role !== 'porteiro';
  const L = ({ to, children, end }) => <NavLink to={to} end={end} onClick={onGo}>{children}</NavLink>;
  return (
    <nav className="nav" aria-label="Principal">
      <h4>Portaria</h4>
      <L to="/" end>Visão geral</L>
      <L to="/encomendas">Encomendas e itens{pending > 0 && <Badge cls="warn"><span className="count">{pending}</span></Badge>}</L>
      {user.role !== 'sindico' && <L to="/novo-recebimento">Novo recebimento</L>}
      <L to="/historico">Histórico e comprovantes</L>
      <h4>Gestão do prédio</h4>
      <L to="/moradores">Moradores</L>
      <L to="/unidades">Unidades</L>
      {manage && <><L to="/usuarios">Usuários e permissões</L><L to="/relatorios">Relatórios</L><L to="/configuracoes">Configurações</L></>}
    </nav>
  );
}

function Panel({ onGo }) {
  const { user, logout } = useApp();
  return (
    <>
      <div className="brand"><img src={logo} alt="" /><div><b>Port Saint John 508</b><span>Portaria EFCSYS</span></div></div>
      <Nav onGo={onGo} />
      <div className="sidefoot">
        <div className="small"><b>{user.name}</b><br /><span className="muted">{ROLE_LABEL[user.role]}</span></div>
        <button className="btn sec" onClick={logout}>Sair da conta</button>
        <Assinatura />
      </div>
    </>
  );
}

export function Shell() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  }, []);
  useEffect(() => { if (!open) return; const k = (e) => e.key === 'Escape' && setOpen(false); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open]);
  return (
    <>
      {api.demo && <div className="demo">Preview com dados demonstrativos — nenhuma mensagem é enviada e nada é salvo fora desta aba.</div>}
      {!online && <div className="offline" role="status">Sem conexão. Registros só são confirmados quando a conexão voltar.</div>}
      <div className="app">
        <aside className="side"><Panel /></aside>
        <div>
          <header className="top">
            <button className="iconbtn" aria-label="Abrir menu" onClick={() => setOpen(true)}>☰</button>
            <span className="brand-s">{TITLES[pathname] || 'Portaria EFCSYS'}</span>
            <ThemeButton />
          </header>
          {open && (
            <div className="drawer" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
              <div className="panel" role="dialog" aria-label="Menu"><div className="row" style={{ justifyContent: 'flex-end' }}><button className="iconbtn" aria-label="Fechar menu" onClick={() => setOpen(false)}>✕</button></div><Panel onGo={() => setOpen(false)} /></div>
            </div>
          )}
          <main className="main">
            <div className="row"><span className="crumb">Port Saint John / {TITLES[pathname] || ''}</span><span className="right crumb"><ThemeButton /></span></div>
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
}
