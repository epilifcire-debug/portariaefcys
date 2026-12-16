SET search_path = portaria;
-- Rode depois de 01-schema.sql. Idempotente.
-- Login por nome de usuário
ALTER TABLE portaria.profiles ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE portaria.profiles DROP CONSTRAINT IF EXISTS profiles_username_format;
ALTER TABLE portaria.profiles ADD CONSTRAINT profiles_username_format CHECK (username IS NULL OR username ~ '^[a-z0-9._-]{3,30}$');
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_key ON portaria.profiles (lower(username));

-- Sessões (cookie httpOnly guarda o token; aqui fica só o hash)
CREATE TABLE IF NOT EXISTS portaria.sessions(
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES portaria.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS sessions_user_idx ON portaria.sessions(user_id);

-- Fotos e assinaturas ficam no próprio banco (entram no backup do banco)
CREATE TABLE IF NOT EXISTS portaria.stored_files(
  path text PRIMARY KEY,
  bucket text NOT NULL CHECK (bucket IN ('parcel-photos','receipt-signatures')),
  mime text NOT NULL,
  bytes bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());

-- Reenvio manual de aviso que falhou
CREATE OR REPLACE FUNCTION portaria.resend_notification(_parcel uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$
BEGIN
  IF current_app_role() IS NULL OR current_app_role() NOT IN ('porteiro','admin_master') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  UPDATE notification_queue q SET state='pendente', attempts=0, next_attempt_at=now(), lease_until=NULL, lease_token=NULL, last_error=NULL, updated_at=now()
  WHERE q.parcel_id=_parcel AND q.state='falhou' AND q.phone IS NOT NULL
    AND EXISTS (SELECT 1 FROM parcels p WHERE p.id=_parcel AND p.status='aguardando_retirada');
  IF NOT FOUND THEN RAISE EXCEPTION 'Aviso não pode ser reenviado'; END IF;
  INSERT INTO audit_log(actor_id,action,entity_id) VALUES (portaria.uid(),'reenvio_aviso',_parcel);
END $$;
