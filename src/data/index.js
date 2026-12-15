import { createDemo } from './demo.js';
import { createLive } from './live.js';

// Demonstração (dados fictícios, sem servidor) só no preview ou com VITE_DEMO=true; o build normal usa a API.
export const DEMO = __PREVIEW__ || import.meta.env.VITE_DEMO === 'true';
export const api = DEMO ? createDemo() : createLive();
