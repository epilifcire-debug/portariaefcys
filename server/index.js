import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { botQueue } from './bot-queue.js';
import { prepareUpload, verifyUpload } from './uploads.js';
import { saveUser } from './users.js';

const env = process.env;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
let adminClient;
const admin = () => (adminClient ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, noSession));
const anon = () => createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, noSession);
const configured = () => !!(env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY && env.SUPABASE_SERVICE_ROLE_KEY);

export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use((_, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' }); next(); });

app.get('/health', (_, res) => res.json({ ok: true }));

// Limite simples em memória: 8 tentativas por IP+usuário a cada 10 min (shortcut: instância única; usar Redis se escalar).
const tries = new Map();
const blocked = (k) => { const t = (tries.get(k) ?? []).filter((x) => Date.now() - x < 6e5); tries.set(k, t); return t.length >= 8; };

app.post('/api/auth/login', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { identifier, password } = req.body ?? {};
  if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) return res.status(400).json({ error: 'Informe usuário ou e-mail e a senha.' });
  if (!configured()) return res.status(503).json({ error: 'Serviço indisponível no momento.' });
  const key = `${req.ip}|${identifier.toLowerCase()}`;
  if (blocked(key)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
  const fail = () => { tries.get(key).push(Date.now()); return res.status(401).json({ error: 'Usuário ou senha incorretos.' }); };
  let email = identifier.trim().toLowerCase();
  if (!email.includes('@')) {
    const { data } = await admin().from('profiles').select('email').ilike('username', email).maybeSingle();
    if (!data) return fail();
    email = data.email;
  }
  const { data, error } = await anon().auth.signInWithPassword({ email, password });
  if (error || !data.session) return fail();
  tries.delete(key);
  res.json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});

// Autentica pelo JWT do navegador; devolve cliente com o JWT (para RPCs que usam auth.uid()).
async function authed(req, res) {
  const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  if (!token || !configured()) { res.status(token ? 503 : 401).json({ error: 'Sessão expirada. Entre novamente.' }); return null; }
  const { data } = await admin().auth.getUser(token);
  if (!data?.user) { res.status(401).json({ error: 'Sessão expirada. Entre novamente.' }); return null; }
  const caller = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, { ...noSession, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: role } = await caller.rpc('current_app_role');
  if (!role) { res.status(403).json({ error: 'Sem permissão.' }); return null; }
  return { user: data.user, caller, role };
}
const route = (fn, roles) => async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const a = await authed(req, res);
    if (!a) return;
    if (!roles.includes(a.role)) return res.status(403).json({ error: 'Sem permissão.' });
    const [code, body] = await fn(a, req.body ?? {});
    res.status(code).json(body);
  } catch { res.status(500).json({ error: 'Não foi possível concluir a operação.' }); }
};
app.post('/api/uploads/prepare', route((a, b) => prepareUpload(admin(), a.user, b), ['porteiro', 'admin_master']));
app.post('/api/uploads/verify', route((a, b) => verifyUpload(admin(), a.user, b), ['porteiro', 'admin_master']));
app.post('/api/users/save', route((a, b) => saveUser(admin(), a.caller, a.role, b), ['sindico', 'admin_master']));

app.post('/api/public/whatsapp/queue/reserve', botQueue(admin, 'reserve'));
app.post('/api/public/whatsapp/queue/ack', botQueue(admin, 'ack'));
app.use('/api', (_, res) => res.status(404).json({ error: 'Não encontrado.' }));

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
app.use(express.static(dist, { index: false, setHeaders: (res, f) => { if (/(index\.html|sw\.js|version\.json|manifest\.webmanifest)$/.test(f)) res.set('Cache-Control', 'no-cache'); } }));
app.get('*', (_, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html'), (e) => e && res.status(404).send('App não compilado. Rode npm run build.')));

if (process.argv[1] === fileURLToPath(import.meta.url)) app.listen(env.PORT || 3000, '0.0.0.0', () => console.log(`Portaria EFCSYS na porta ${env.PORT || 3000}`));
