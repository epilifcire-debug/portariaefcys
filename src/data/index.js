import { createDemo } from './demo.js';
import { createLive } from './live.js';

// Sem URL do Supabase configurada, o app abre em modo demonstrativo (preview).
export const DEMO = !import.meta.env.VITE_SUPABASE_URL;
export const api = DEMO ? createDemo() : createLive();
