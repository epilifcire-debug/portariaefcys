import { useApp } from '../lib/app.js';
import { Children, cloneElement, createContext, useCallback, useContext, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';

/* Toasts */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((text, kind = '') => {
    const id = Math.random();
    setList((l) => [...l, { id, text, kind }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

/* Campo com label visível, erro junto do campo */
export function Field({ label, error, hint, warn, children }) {
  const id = useId();
  const child = Children.only(children);
  const dica = warn ? 'Conferir: a leitura da etiqueta ficou incerta.' : hint;
  return (
    <div className={`field${warn ? ' warn' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(child, { id, 'aria-describedby': error ? `${id}-e` : dica ? `${id}-h` : undefined })}
      {error ? <span className="err" id={`${id}-e`}>{error}</span> : dica ? <span className="hint" id={`${id}-h`}>{dica}</span> : null}
    </div>
  );
}

export const Badge = ({ cls = '', children }) => <span className={`badge ${cls}`}>{children}</span>;

export function Empty({ title, text, children }) {
  return <div className="empty"><h3>{title}</h3>{text && <p>{text}</p>}{children}</div>;
}

/* Modal com <dialog>: foco preso, Esc fecha, foco volta ao botão que abriu */
export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  const tid = useId();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={tid} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="mh"><h2 id={tid}>{title}</h2><button type="button" className="iconbtn" aria-label="Fechar" onClick={onClose}>✕</button></div>
      <div className="mb">{children}</div>
    </dialog>
  );
}

/* Skeleton: aparece só se a busca passar de 150ms */
export function useDelayed(on, ms = 150) {
  const [v, setV] = useState(false);
  useEffect(() => { if (!on) { setV(false); return; } const t = setTimeout(() => setV(true), ms); return () => clearTimeout(t); }, [on, ms]);
  return v;
}
export function ListSkeleton({ rows = 4 }) {
  return (
    <div className="list" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div className="item" key={i} style={{ gridTemplateColumns: '1fr auto' }}>
          <div className="stack-s"><div className="sk sk-t" /><div className="sk sk-l" style={{ width: '75%' }} /></div>
          <div className="sk sk-l" style={{ width: 96, height: 24 }} />
        </div>
      ))}
    </div>
  );
}

/* Busca assíncrona com loading/erro/recarregar */
export function useAsync(fn, deps) {
  const [s, setS] = useState({ data: null, error: null, loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setS((x) => ({ ...x, loading: true, error: null }));
    fn().then((data) => live && setS({ data, error: null, loading: false }), (error) => live && setS({ data: null, error, loading: false }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...s, reload: () => setN((x) => x + 1) };
}
export function LoadError({ error, onRetry }) {
  return <Empty title="Não foi possível carregar" text={error?.message || 'Tente novamente em instantes.'}><button className="btn sec" onClick={onRetry}>Tentar novamente</button></Empty>;
}

/* Assinatura desenhada: PNG 800×240, fundo branco, traço escuro */
export function SignaturePad({ ref, onInk }) {
  const cv = useRef(null);
  const st = useRef({ on: false, last: null, len: 0, x0: 800, x1: 0, y0: 240, y1: 0 });
  const fill = () => { const c = cv.current.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 800, 240); };
  useEffect(() => { const c = cv.current.getContext('2d'); fill(); c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#302A26'; }, []);
  const valid = () => { const s = st.current; return s.len > 120 && s.x1 - s.x0 > 30 && s.y1 - s.y0 > 10; };
  useImperativeHandle(ref, () => ({
    valid,
    toDataURL: () => cv.current.toDataURL('image/png'),
    clear: () => { fill(); st.current = { on: false, last: null, len: 0, x0: 800, x1: 0, y0: 240, y1: 0 }; onInk?.(false); },
  }));
  const pt = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) * 800) / r.width, ((e.clientY - r.top) * 240) / r.height]; };
  return (
    <canvas ref={cv} width="800" height="240" className="sigpad" aria-label="Área de assinatura: desenhe com o dedo ou o mouse"
      onPointerDown={(e) => { cv.current.setPointerCapture(e.pointerId); st.current.on = true; st.current.last = pt(e); }}
      onPointerUp={() => { st.current.on = false; onInk?.(valid()); }}
      onPointerMove={(e) => {
        const s = st.current; if (!s.on) return;
        const p = pt(e), c = cv.current.getContext('2d');
        c.beginPath(); c.moveTo(...s.last); c.lineTo(...p); c.stroke();
        s.len += Math.hypot(p[0] - s.last[0], p[1] - s.last[1]); s.last = p;
        s.x0 = Math.min(s.x0, p[0]); s.x1 = Math.max(s.x1, p[0]); s.y0 = Math.min(s.y0, p[1]); s.y1 = Math.max(s.y1, p[1]);
      }} />
  );
}

export function Assinatura() {
  const { signature } = useApp();
  return (
    <p className="sig">
      <a href="https://www.efcsys.com" target="_blank" rel="noopener noreferrer">{signature || 'Desenvolvido por EFCsys • Todos os direitos reservados.'}</a>
      <span className="ver">v{__APP_VERSION__}</span>
    </p>
  );
}
