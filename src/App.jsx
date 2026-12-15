import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api } from './data/index.js';
import { AppCtx, useApp } from './lib/app.js';
import { startPwa } from './lib/pwa.js';
import { wait } from './lib/format.js';
import logo from './assets/logo.png';
import { Shell } from './components/Shell.jsx';
import { ErrorScreen, UpdatePrompt } from './components/System.jsx';
import { ToastProvider } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Home from './pages/Home.jsx';
import Parcels from './pages/Parcels.jsx';
import NewReceiving from './pages/NewReceiving.jsx';
import { Residents, Units, Users, Reports, Settings } from './pages/Manage.jsx';

const Router = __PREVIEW__ ? HashRouter : BrowserRouter; // o preview roda dentro de uma página; o app de verdade usa rotas normais

function Guard({ children, manage }) {
  const { user } = useApp();
  if (!user) return <Navigate to="/login" replace />;
  if (manage && user.role === 'porteiro') return <ErrorScreen kind="acesso" inline />;
  return children;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [boot, setBoot] = useState(null);
  const [signature, setSignature] = useState('by: efcsys');
  const [pending, setPending] = useState(0);
  const [update, setUpdate] = useState(null);

  const init = useCallback(async () => {
    setBoot(null);
    try { const [u] = await Promise.all([api.session(), wait(700)]); setUser(u); setReady(true); }
    catch (e) { setBoot(e); setReady(true); }
  }, []);
  useEffect(() => { init(); }, [init]);
  useEffect(() => api.onSignedOut?.(() => setUser(null)), []);
  useEffect(() => {
    if (!user) return;
    api.building().then((b) => setSignature(b.signature)).catch(() => {});
    api.stats().then((s) => setPending(s.pending)).catch(() => {});
  }, [user]);
  useEffect(() => {
    if (__PREVIEW__ || !import.meta.env.PROD) return;
    const up = startPwa({ onNeedRefresh: () => setUpdate(() => up) });
  }, []);

  const logout = useCallback(async () => { await api.logout(); setUser(null); }, []);
  const ctx = useMemo(() => ({ user, setUser, logout, signature, setSignature, pending, setPending, showUpdate: () => setUpdate(() => () => location.reload()) }), [user, logout, signature, pending]);

  if (!ready) return <div className="splash"><img src={logo} alt="Portaria EFCSYS" /></div>;
  if (boot) return <ErrorScreen kind={navigator.onLine ? 'erro' : 'offline'} detail={boot.message} onRetry={init} />;
  return (
    <AppCtx.Provider value={ctx}>
      <ToastProvider>
        <Router>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            {api.demo && <Route path="/previa-erro" element={<ErrorScreen kind="erro" detail="Exemplo de detalhe técnico (somente no preview)" onRetry={() => history.back()} />} />}
            {api.demo && <Route path="/previa-offline" element={<ErrorScreen kind="offline" onRetry={() => history.back()} />} />}
            <Route element={<Guard><Shell /></Guard>}>
              <Route path="/" element={<Home />} />
              <Route path="/encomendas" element={<Parcels />} />
              <Route path="/historico" element={<Parcels history />} />
              <Route path="/novo-recebimento" element={<NewReceiving />} />
              <Route path="/moradores" element={<Residents />} />
              <Route path="/unidades" element={<Units />} />
              <Route path="/usuarios" element={<Guard manage><Users /></Guard>} />
              <Route path="/relatorios" element={<Guard manage><Reports /></Guard>} />
              <Route path="/configuracoes" element={<Guard manage><Settings /></Guard>} />
            </Route>
            <Route path="*" element={<ErrorScreen kind={404} />} />
          </Routes>
        </Router>
        {update && <UpdatePrompt onUpdate={() => update(true)} onLater={() => setUpdate(null)} />}
      </ToastProvider>
    </AppCtx.Provider>
  );
}
