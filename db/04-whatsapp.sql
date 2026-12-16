SET search_path = portaria;
-- Rode depois de 03. Idempotente. Sessão do WhatsApp e estado da conexão ficam no Postgres.
CREATE TABLE IF NOT EXISTS portaria.whatsapp_auth(
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS portaria.whatsapp_state(
  id integer PRIMARY KEY CHECK (id = 1),
  status text NOT NULL DEFAULT 'desconectado' CHECK (status IN ('desconectado','aguardando_qr','conectado')),
  qr text,
  phone text,
  updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO portaria.whatsapp_state(id) VALUES (1) ON CONFLICT DO NOTHING;
