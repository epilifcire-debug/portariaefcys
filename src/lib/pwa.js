import { registerSW } from 'virtual:pwa-register';

// Registro do service worker com aviso (registerType: 'prompt'). Devolve a função que aplica a atualização.
export function startPwa({ onNeedRefresh }) {
  return registerSW({ onNeedRefresh, onRegisterError: () => {} });
}
