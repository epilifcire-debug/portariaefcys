-- Rode depois de 01-banco-de-dados.sql. Idempotente.
-- 1) Login por nome de usuário
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_username_format;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_username_format CHECK (username IS NULL OR username ~ '^[a-z0-9._-]{3,30}$');
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_key ON public.profiles (lower(username));

-- 2) Reenvio manual de aviso que falhou
CREATE OR REPLACE FUNCTION public.resend_notification(_parcel uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_app_role() IS NULL OR current_app_role() NOT IN ('porteiro','admin_master') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  UPDATE notification_queue q SET state='pendente', attempts=0, next_attempt_at=now(), lease_until=NULL, lease_token=NULL, last_error=NULL, updated_at=now()
  WHERE q.parcel_id=_parcel AND q.state='falhou' AND q.phone IS NOT NULL
    AND EXISTS (SELECT 1 FROM parcels p WHERE p.id=_parcel AND p.status='aguardando_retirada');
  IF NOT FOUND THEN RAISE EXCEPTION 'Aviso não pode ser reenviado'; END IF;
  INSERT INTO audit_log(actor_id,action,entity_id) VALUES (auth.uid(),'reenvio_aviso',_parcel);
END $$;
REVOKE ALL ON FUNCTION public.resend_notification(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resend_notification(uuid) TO authenticated;
