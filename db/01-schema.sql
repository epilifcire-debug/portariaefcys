-- Portaria EFCSYS: esquema para Postgres puro (Shard Cloud). Gerado a partir do SQL original (Supabase)
-- removendo GRANT/REVOKE/RLS/buckets. Quem autoriza é o servidor Node + as funções SECURITY DEFINER abaixo,
-- que leem o usuário da sessão em portaria.uid() (definido pelo servidor a cada transação).
-- Rode uma vez, com o usuário dono do banco.

CREATE SCHEMA IF NOT EXISTS portaria;
SET search_path = portaria;
CREATE TABLE portaria.users(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION portaria.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
-- Portaria EFCSYS — recriação completa do banco em um Supabase novo
-- Fonte: esquema publicado e drizzle/migrations/0000 a 0005.
-- Execute este arquivo primeiro e 04-dados-exemplo.sql depois.
-- Não contém valores de secrets, chaves, usuários, moradores ou dados operacionais.
--
-- AUTH (configuração no painel do Supabase, não por este SQL):
-- - Habilite o provedor Email com senha. O app não chama signUp e não possui cadastro público.
-- - Habilite recuperação de senha e cadastre a URL pública do novo app em Redirect URLs,
--   incluindo /reset-password. Convites administrativos também precisam dessa allowlist.
-- - Confirmação de e-mail: não existe configuração versionada no repositório; o estado atual
--   dessa opção não pôde ser exportado pelas fontes disponíveis. Defina-a conscientemente no
--   novo projeto. Não presuma que uma conta exista sem criá-la pelo Auth.
-- - Provedores sociais, SSO, campos obrigatórios em user_metadata e triggers de Auth: não existe.
-- - O primeiro Master é criado por uma conta real do Auth + bootstrap_master via service_role;
--   consulte 08-checklist-recriacao.md. Nunca coloque service_role no frontend.
--
-- PRÉ-REQUISITO: schemas auth e storage nativos do Supabase.

BEGIN;



-- ============================================================
-- 0000_portaria_core.sql
-- ============================================================

CREATE TYPE portaria.app_role AS ENUM ('porteiro','sindico','admin_master');
CREATE TABLE portaria.profiles(id uuid PRIMARY KEY REFERENCES portaria.users(id) ON DELETE CASCADE,name text NOT NULL CHECK(length(name) BETWEEN 1 AND 150),email text NOT NULL UNIQUE,active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());   
CREATE TABLE portaria.user_roles(user_id uuid PRIMARY KEY REFERENCES portaria.users(id) ON DELETE CASCADE,role portaria.app_role NOT NULL,created_at timestamptz NOT NULL DEFAULT now());   
CREATE FUNCTION portaria.current_app_role() RETURNS portaria.app_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = portaria AS $$ SELECT r.role FROM portaria.user_roles r JOIN portaria.profiles p ON p.id=r.user_id WHERE r.user_id=portaria.uid() AND p.active $$;  
 
CREATE TABLE portaria.building(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),singleton boolean NOT NULL DEFAULT true UNIQUE CHECK(singleton),name text NOT NULL DEFAULT 'Port Saint John',address_number text NOT NULL DEFAULT '508' CHECK(address_number='508'),signature text NOT NULL DEFAULT 'by: efcsys',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());    
CREATE TABLE portaria.units(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),building_id uuid NOT NULL REFERENCES portaria.building(id),apartment text NOT NULL UNIQUE,floor integer NOT NULL CHECK(floor BETWEEN 1 AND 12),position integer NOT NULL CHECK(position BETWEEN 1 AND 4),created_at timestamptz NOT NULL DEFAULT now(),CHECK(apartment=(floor*100+position)::text),UNIQUE(building_id,floor,position));    
CREATE TABLE portaria.residents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL CHECK(length(name) BETWEEN 1 AND 150),apartment text NOT NULL REFERENCES portaria.units(apartment),whatsapp text CHECK(whatsapp IS NULL OR whatsapp ~ '^55[0-9]{10,11}$'),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());     CREATE INDEX residents_unit_idx ON portaria.residents(apartment,active);
CREATE SEQUENCE portaria.parcel_protocol_seq;
CREATE TABLE portaria.parcels(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),protocol text NOT NULL UNIQUE DEFAULT ('PSJ-'||lpad(nextval('portaria.parcel_protocol_seq')::text,8,'0')),request_id uuid NOT NULL UNIQUE,type text NOT NULL CHECK(type IN ('encomenda','item_deixado')),resident_id uuid NOT NULL REFERENCES portaria.residents(id),recipient_name text NOT NULL,apartment text NOT NULL REFERENCES portaria.units(apartment),recipient_whatsapp text,description text NOT NULL CHECK(length(description) BETWEEN 1 AND 500),sender text NOT NULL CHECK(length(sender) BETWEEN 1 AND 200),tracking text,notes text NOT NULL DEFAULT '' CHECK(length(notes)<=2000),photo_path text,officer_id uuid NOT NULL REFERENCES portaria.profiles(id),officer_name text NOT NULL,status text NOT NULL DEFAULT 'aguardando_retirada' CHECK(status IN ('aguardando_retirada','retirado','cancelado')),cancellation_reason text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());     CREATE UNIQUE INDEX parcels_tracking_unique ON portaria.parcels(lower(btrim(tracking))) WHERE tracking IS NOT NULL AND btrim(tracking)<>''; CREATE INDEX parcels_search_idx ON portaria.parcels(apartment,status,created_at DESC); CREATE INDEX parcels_created_idx ON portaria.parcels(created_at DESC);
CREATE TABLE portaria.withdrawals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),request_id uuid NOT NULL UNIQUE,apartment text NOT NULL REFERENCES portaria.units(apartment),receiver text NOT NULL CHECK(length(receiver) BETWEEN 1 AND 150),third_party boolean NOT NULL,authorized_by text,signature_path text NOT NULL UNIQUE,officer_id uuid NOT NULL REFERENCES portaria.profiles(id),officer_name text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),CHECK(NOT third_party OR length(btrim(authorized_by))>0));    
CREATE TABLE portaria.withdrawal_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),withdrawal_id uuid NOT NULL REFERENCES portaria.withdrawals(id),parcel_id uuid NOT NULL UNIQUE REFERENCES portaria.parcels(id),snapshot jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());    
CREATE TABLE portaria.receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),withdrawal_id uuid NOT NULL UNIQUE REFERENCES portaria.withdrawals(id),snapshot jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());    
CREATE TABLE portaria.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid,action text NOT NULL,entity_id uuid,detail jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());     CREATE INDEX audit_entity_idx ON portaria.audit_log(entity_id,created_at);
CREATE TABLE portaria.notification_queue(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),parcel_id uuid NOT NULL UNIQUE REFERENCES portaria.parcels(id),dedup_key text NOT NULL UNIQUE,phone text,message text NOT NULL,state text NOT NULL DEFAULT 'pendente' CHECK(state IN ('pendente','processando','enviado','falhou')),attempts integer NOT NULL DEFAULT 0,next_attempt_at timestamptz NOT NULL DEFAULT now(),lease_until timestamptz,lease_token uuid,last_error text,message_id text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());     CREATE INDEX queue_due_idx ON portaria.notification_queue(state,next_attempt_at);
CREATE TABLE portaria.private_uploads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),path text NOT NULL UNIQUE,bucket text NOT NULL CHECK(bucket IN ('parcel-photos','receipt-signatures')),owner_id uuid NOT NULL REFERENCES portaria.profiles(id),verified boolean NOT NULL DEFAULT false,finalized boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());    
 

-- ============================================================
-- 0001_portaria_transactions.sql
-- ============================================================

CREATE FUNCTION portaria.save_resident(_id uuid,_name text,_apartment text,_whatsapp text,_active boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ BEGIN IF current_app_role() IS NULL OR current_app_role() NOT IN ('sindico','admin_master') THEN RAISE EXCEPTION 'Forbidden'; END IF; INSERT INTO residents(id,name,apartment,whatsapp,active) VALUES(_id,btrim(_name),_apartment,nullif(_whatsapp,''),_active) ON CONFLICT(id) DO UPDATE SET name=excluded.name,apartment=excluded.apartment,whatsapp=excluded.whatsapp,active=excluded.active,updated_at=now(); INSERT INTO audit_log(actor_id,action,entity_id) VALUES(portaria.uid(),'resident_saved',_id); RETURN _id; END $$;
CREATE FUNCTION portaria.register_parcel(_request uuid,_resident uuid,_apartment text,_type text,_description text,_sender text,_tracking text,_notes text,_photo text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ DECLARE r residents; p parcels; who text; BEGIN IF current_app_role() IS NULL OR current_app_role() NOT IN ('porteiro','admin_master') THEN RAISE EXCEPTION 'Forbidden'; END IF; PERFORM pg_advisory_xact_lock(hashtextextended(_request::text,0)); SELECT * INTO p FROM parcels WHERE request_id=_request; IF FOUND THEN IF p.officer_id<>portaria.uid() THEN RAISE EXCEPTION 'Forbidden'; END IF; RETURN p.id; END IF; SELECT * INTO r FROM residents WHERE id=_resident AND active AND apartment=_apartment; IF NOT FOUND THEN RAISE EXCEPTION 'Morador ou apartamento inválido'; END IF; IF _photo IS NOT NULL THEN PERFORM 1 FROM private_uploads WHERE path=_photo AND bucket='parcel-photos' AND owner_id=portaria.uid() AND verified AND NOT finalized; IF NOT FOUND THEN RAISE EXCEPTION 'Foto não validada'; END IF; END IF; SELECT name INTO who FROM profiles WHERE id=portaria.uid(); INSERT INTO parcels(request_id,type,resident_id,recipient_name,apartment,recipient_whatsapp,description,sender,tracking,notes,photo_path,officer_id,officer_name) VALUES(_request,_type,r.id,r.name,r.apartment,r.whatsapp,btrim(_description),btrim(_sender),nullif(btrim(_tracking),''),_notes,_photo,portaria.uid(),who) RETURNING * INTO p; INSERT INTO notification_queue(parcel_id,dedup_key,phone,message,last_error) VALUES(p.id,'received:'||p.id,r.whatsapp,'📦 Olá, '||r.name||'! '||CASE WHEN _type='encomenda' THEN 'Uma encomenda para você chegou à portaria do prédio' ELSE 'Um item foi deixado para você na portaria do prédio' END||', para o apartamento '||r.apartment||', e está aguardando retirada.',CASE WHEN r.whatsapp IS NULL THEN 'Sem WhatsApp cadastrado' END); UPDATE private_uploads SET finalized=true WHERE path=_photo; INSERT INTO audit_log(actor_id,action,entity_id) VALUES(portaria.uid(),'recebimento',p.id); RETURN p.id; END $$;
CREATE FUNCTION portaria.cancel_parcel(_id uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ BEGIN IF current_app_role() IS NULL OR current_app_role() NOT IN ('porteiro','admin_master') THEN RAISE EXCEPTION 'Forbidden'; END IF; IF coalesce(length(btrim(_reason)),0) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Informe o motivo'; END IF; UPDATE parcels SET status='cancelado',cancellation_reason=btrim(_reason),updated_at=now() WHERE id=_id AND status='aguardando_retirada'; IF NOT FOUND THEN RAISE EXCEPTION 'Item não está pendente'; END IF; UPDATE notification_queue SET state='falhou',last_error='Recebimento cancelado',lease_until=NULL,lease_token=NULL WHERE parcel_id=_id AND state<>'enviado'; INSERT INTO audit_log(actor_id,action,entity_id,detail) VALUES(portaria.uid(),'cancelamento',_id,jsonb_build_object('motivo',_reason)); END $$;
CREATE FUNCTION portaria.complete_withdrawal(_request uuid,_ids uuid[],_receiver text,_third boolean,_authorization text,_signature text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ DECLARE w withdrawals; a text; who text; snapshot jsonb; BEGIN IF current_app_role() IS NULL OR current_app_role() NOT IN ('porteiro','admin_master') THEN RAISE EXCEPTION 'Forbidden'; END IF; IF coalesce(cardinality(_ids),0) NOT BETWEEN 1 AND 100 OR cardinality(_ids)<>(SELECT count(DISTINCT x) FROM unnest(_ids) x) OR coalesce(length(btrim(_receiver)),0) NOT BETWEEN 1 AND 150 OR (_third AND coalesce(length(btrim(_authorization)),0)=0) THEN RAISE EXCEPTION 'Dados da retirada inválidos'; END IF; PERFORM pg_advisory_xact_lock(hashtextextended(_request::text,0)); SELECT * INTO w FROM withdrawals WHERE request_id=_request; IF FOUND THEN IF w.officer_id<>portaria.uid() THEN RAISE EXCEPTION 'Forbidden'; END IF; RETURN w.id; END IF; PERFORM 1 FROM private_uploads WHERE path=_signature AND bucket='receipt-signatures' AND owner_id=portaria.uid() AND verified AND NOT finalized FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não validada'; END IF; PERFORM id FROM parcels WHERE id=ANY(_ids) ORDER BY id FOR UPDATE; IF (SELECT count(*) FROM parcels WHERE id=ANY(_ids) AND status='aguardando_retirada')<>cardinality(_ids) OR (SELECT count(DISTINCT apartment) FROM parcels WHERE id=ANY(_ids))<>1 THEN RAISE EXCEPTION 'Itens já retirados, cancelados ou de unidades diferentes'; END IF; SELECT apartment INTO a FROM parcels WHERE id=_ids[1]; SELECT name INTO who FROM profiles WHERE id=portaria.uid(); INSERT INTO withdrawals(request_id,apartment,receiver,third_party,authorized_by,signature_path,officer_id,officer_name) VALUES(_request,a,btrim(_receiver),_third,nullif(btrim(_authorization),''),_signature,portaria.uid(),who) RETURNING * INTO w; INSERT INTO withdrawal_items(withdrawal_id,parcel_id,snapshot) SELECT w.id,id,jsonb_build_object('id',id,'protocol',protocol,'description',description,'name',recipient_name,'apartment',apartment,'sender',sender,'tracking',tracking) FROM parcels WHERE id=ANY(_ids); SELECT jsonb_agg(i.snapshot ORDER BY i.parcel_id) INTO snapshot FROM withdrawal_items i WHERE withdrawal_id=w.id; INSERT INTO receipts(withdrawal_id,snapshot) VALUES(w.id,jsonb_build_object('withdrawal',to_jsonb(w),'items',snapshot,'declaration','Confirmo o recebimento dos itens relacionados')); UPDATE parcels SET status='retirado',updated_at=now() WHERE id=ANY(_ids); UPDATE private_uploads SET finalized=true WHERE path=_signature; INSERT INTO audit_log(actor_id,action,entity_id,detail) VALUES(portaria.uid(),'retirada',w.id,jsonb_build_object('itens',_ids)); RETURN w.id; END $$;
CREATE FUNCTION portaria.save_building_signature(_value text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ BEGIN IF current_app_role() IS NULL OR current_app_role()<>'admin_master' THEN RAISE EXCEPTION 'Forbidden'; END IF; IF length(_value) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Assinatura inválida'; END IF; UPDATE building SET signature=_value,updated_at=now(); INSERT INTO audit_log(actor_id,action) VALUES(portaria.uid(),'settings_updated'); END $$;
 
CREATE FUNCTION portaria.claim_notifications(_limit integer) RETURNS SETOF portaria.notification_queue LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ BEGIN RETURN QUERY WITH candidate AS (SELECT q.id FROM notification_queue q JOIN parcels p ON p.id=q.parcel_id WHERE p.status='aguardando_retirada' AND q.phone IS NOT NULL AND q.attempts<8 AND ((q.state IN ('pendente','falhou') AND q.next_attempt_at<=now()) OR (q.state='processando' AND q.lease_until<now())) ORDER BY q.created_at FOR UPDATE OF q SKIP LOCKED LIMIT least(greatest(_limit,1),20)) UPDATE notification_queue q SET state='processando',attempts=q.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',updated_at=now() FROM candidate c WHERE q.id=c.id RETURNING q.*; END $$;
CREATE FUNCTION portaria.confirm_notification(_id uuid,_lease uuid,_success boolean,_message_id text,_error text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ BEGIN IF _success AND coalesce(length(btrim(_message_id)),0)=0 THEN RAISE EXCEPTION 'Message id required'; END IF; UPDATE notification_queue SET state=CASE WHEN _success THEN 'enviado' ELSE 'falhou' END,message_id=CASE WHEN _success THEN _message_id END,last_error=CASE WHEN _success THEN NULL ELSE left(_error,1000) END,next_attempt_at=now()+make_interval(secs=>least(86400,60*power(2,attempts)::integer)),lease_until=NULL,lease_token=NULL,updated_at=now() WHERE id=_id AND lease_token=_lease AND state='processando' AND lease_until>now(); RETURN FOUND; END $$;  
CREATE FUNCTION portaria.admin_save_user(_id uuid,_name text,_email text,_role portaria.app_role,_active boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ DECLARE caller app_role; target app_role; BEGIN caller:=current_app_role(); SELECT role INTO target FROM user_roles WHERE user_id=_id; IF caller IS NULL OR caller NOT IN ('sindico','admin_master') OR (caller='sindico' AND (_role<>'porteiro' OR (target IS NOT NULL AND target<>'porteiro'))) OR (_id=portaria.uid() AND (_role<>caller OR NOT _active)) THEN RAISE EXCEPTION 'Forbidden'; END IF; INSERT INTO profiles(id,name,email,active) VALUES(_id,btrim(_name),lower(_email),_active) ON CONFLICT(id) DO UPDATE SET name=excluded.name,active=excluded.active,updated_at=now(); INSERT INTO user_roles(user_id,role) VALUES(_id,_role) ON CONFLICT(user_id) DO UPDATE SET role=excluded.role; INSERT INTO audit_log(actor_id,action,entity_id,detail) VALUES(portaria.uid(),'user_saved',_id,jsonb_build_object('role',_role,'active',_active)); END $$;  

-- ============================================================
-- 0002_portaria_operation_hardening.sql
-- ============================================================

CREATE OR REPLACE FUNCTION portaria.register_parcel(_request uuid,_resident uuid,_apartment text,_type text,_description text,_sender text,_tracking text,_notes text,_photo text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ DECLARE r residents; p parcels; who text; photo text; BEGIN IF current_app_role() IS NULL OR current_app_role() NOT IN ('porteiro','admin_master') THEN RAISE EXCEPTION 'Forbidden'; END IF; photo:=nullif(_photo,''); PERFORM pg_advisory_xact_lock(hashtextextended(_request::text,0)); SELECT * INTO p FROM parcels WHERE request_id=_request; IF FOUND THEN IF p.officer_id<>portaria.uid() THEN RAISE EXCEPTION 'Forbidden'; END IF; RETURN p.id; END IF; SELECT * INTO r FROM residents WHERE id=_resident AND active AND apartment=_apartment; IF NOT FOUND THEN RAISE EXCEPTION 'Morador ou apartamento inválido'; END IF; IF photo IS NOT NULL THEN PERFORM 1 FROM private_uploads WHERE path=photo AND bucket='parcel-photos' AND owner_id=portaria.uid() AND verified AND NOT finalized FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Foto não validada'; END IF; END IF; SELECT name INTO who FROM profiles WHERE id=portaria.uid(); INSERT INTO parcels(request_id,type,resident_id,recipient_name,apartment,recipient_whatsapp,description,sender,tracking,notes,photo_path,officer_id,officer_name) VALUES(_request,_type,r.id,r.name,r.apartment,r.whatsapp,btrim(_description),btrim(_sender),nullif(btrim(_tracking),''),_notes,photo,portaria.uid(),who) RETURNING * INTO p; INSERT INTO notification_queue(parcel_id,dedup_key,phone,message,last_error) VALUES(p.id,'received:'||p.id,r.whatsapp,'📦 Olá, '||r.name||'! '||CASE WHEN _type='encomenda' THEN 'Uma encomenda para você chegou à portaria do prédio' ELSE 'Um item foi deixado para você na portaria do prédio' END||', para o apartamento '||r.apartment||', e está aguardando retirada.',CASE WHEN r.whatsapp IS NULL THEN 'Sem WhatsApp cadastrado' END); UPDATE private_uploads SET finalized=true WHERE path=photo; INSERT INTO audit_log(actor_id,action,entity_id) VALUES(portaria.uid(),'recebimento',p.id); RETURN p.id; END $$;
CREATE TABLE portaria.integration_state(id text PRIMARY KEY,status text NOT NULL DEFAULT 'ready',reason text,updated_at timestamptz NOT NULL DEFAULT now());  
CREATE FUNCTION portaria.bootstrap_master(_id uuid,_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ BEGIN PERFORM pg_advisory_xact_lock(hashtextextended('portaria_first_master',0)); IF EXISTS(SELECT 1 FROM user_roles WHERE role='admin_master') THEN RAISE EXCEPTION 'Master already configured'; END IF; IF NOT EXISTS(SELECT 1 FROM portaria.users WHERE id=_id AND lower(email)=lower(_email)) THEN RAISE EXCEPTION 'Account mismatch'; END IF; INSERT INTO profiles(id,name,email,active) VALUES(_id,'Proprietário',lower(_email),true); INSERT INTO user_roles(user_id,role) VALUES(_id,'admin_master'); INSERT INTO audit_log(action,entity_id) VALUES('owner_bootstrap',_id); END $$;  
CREATE FUNCTION portaria.dashboard_stats() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = portaria AS $$ SELECT jsonb_build_object('pending',(SELECT count(*) FROM parcels WHERE status='aguardando_retirada'),'receivedToday',(SELECT count(*) FROM parcels WHERE (created_at AT TIME ZONE 'America/Sao_Paulo')::date=(now() AT TIME ZONE 'America/Sao_Paulo')::date),'withdrawnToday',(SELECT count(*) FROM withdrawal_items i JOIN withdrawals w ON w.id=i.withdrawal_id WHERE (w.created_at AT TIME ZONE 'America/Sao_Paulo')::date=(now() AT TIME ZONE 'America/Sao_Paulo')::date)) $$;  
CREATE FUNCTION portaria.parcel_page(_offset integer,_limit integer,_search text,_status text,_type text,_apartment text,_start text,_end text,_history boolean) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = portaria AS $$ WITH filtered AS (SELECT p.* FROM parcels p WHERE (_search='' OR p.recipient_name ILIKE '%'||_search||'%' OR p.apartment ILIKE '%'||_search||'%' OR p.protocol ILIKE '%'||_search||'%') AND (_status='' OR p.status=_status) AND (_type='' OR p.type=_type) AND (_apartment='' OR p.apartment=_apartment) AND (_start='' OR (p.created_at AT TIME ZONE 'America/Sao_Paulo')::date>=nullif(_start,'')::date) AND (_end='' OR (p.created_at AT TIME ZONE 'America/Sao_Paulo')::date<=nullif(_end,'')::date) AND (NOT _history OR p.status<>'aguardando_retirada')), paged AS (SELECT * FROM filtered ORDER BY created_at DESC LIMIT least(greatest(_limit,1),100) OFFSET greatest(_offset,0)) SELECT jsonb_build_object('count',(SELECT count(*) FROM filtered),'rows',coalesce((SELECT jsonb_agg(to_jsonb(paged)) FROM paged),'[]'::jsonb),'summary',jsonb_build_object('pending',(SELECT count(*) FROM filtered WHERE status='aguardando_retirada'),'done',(SELECT count(*) FROM filtered WHERE status='retirado'),'cancelled',(SELECT count(*) FROM filtered WHERE status='cancelado'))) $$;  

-- ============================================================
-- 0003_portaria_settings_scope.sql
-- ============================================================

CREATE OR REPLACE FUNCTION portaria.save_building_signature(_value text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$ BEGIN IF current_app_role() IS NULL OR current_app_role()<>'admin_master' THEN RAISE EXCEPTION 'Forbidden'; END IF; IF coalesce(length(btrim(_value)),0) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Assinatura inválida'; END IF; UPDATE building SET signature=btrim(_value),updated_at=now() WHERE singleton=true; INSERT INTO audit_log(actor_id,action) VALUES(portaria.uid(),'settings_updated'); END $$;

-- ============================================================
-- 0004_portaria_private_file_access.sql
-- ============================================================

 

-- ============================================================
-- 0005_whatsapp_queue_contract.sql
-- ============================================================

ALTER TABLE portaria.notification_queue ADD COLUMN is_test boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION portaria.reserve_notification_batch(_batch_size integer, _lease_seconds integer, _test_only boolean DEFAULT false)
RETURNS SETOF portaria.notification_queue LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$
BEGIN
 IF _batch_size NOT BETWEEN 1 AND 20 OR _lease_seconds NOT BETWEEN 30 AND 600 THEN RAISE EXCEPTION 'Invalid reservation bounds'; END IF;
 RETURN QUERY WITH candidate AS (
 SELECT q.id FROM portaria.notification_queue q JOIN portaria.parcels p ON p.id=q.parcel_id
 WHERE q.is_test=_test_only AND (_test_only OR (p.status='aguardando_retirada' AND q.phone IS NOT NULL))
 AND ((q.state IN ('pendente','falhou') AND q.attempts<8 AND q.next_attempt_at<=now()) OR (q.state='processando' AND q.lease_until<=now()))
 ORDER BY q.created_at,q.id FOR UPDATE OF q SKIP LOCKED LIMIT _batch_size
 ) UPDATE portaria.notification_queue q SET state='processando',attempts=q.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+make_interval(secs=>_lease_seconds),updated_at=now() FROM candidate c WHERE q.id=c.id RETURNING q.*;
END $$;


CREATE OR REPLACE FUNCTION portaria.ack_notification(_id uuid,_lease_token uuid,_status text,_external_message_id text,_error_code text,_error_message text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = portaria AS $$
DECLARE q portaria.notification_queue;
BEGIN
 IF _status NOT IN ('sent','failed') OR (_status='sent' AND coalesce(length(btrim(_external_message_id)),0)=0) OR (_status='failed' AND (coalesce(length(btrim(_error_code)),0)=0 OR coalesce(length(btrim(_error_message)),0)=0)) THEN RAISE EXCEPTION 'Invalid acknowledgement'; END IF;
 SELECT * INTO q FROM portaria.notification_queue WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','reservation_not_found'); END IF;
 IF q.lease_token IS DISTINCT FROM _lease_token THEN RETURN jsonb_build_object('success',false,'error','reservation_conflict'); END IF;
 IF q.state='enviado' AND _status='sent' AND q.message_id=_external_message_id THEN RETURN jsonb_build_object('success',true,'id',q.id,'status','sent','idempotent',true); END IF;
 IF q.state<>'processando' OR q.lease_until IS NULL OR q.lease_until<=now() THEN RETURN jsonb_build_object('success',false,'error','reservation_expired_or_completed'); END IF;
 UPDATE portaria.notification_queue SET state=CASE WHEN _status='sent' THEN 'enviado' ELSE 'falhou' END,message_id=CASE WHEN _status='sent' THEN _external_message_id ELSE NULL END,last_error=CASE WHEN _status='failed' THEN left(_error_code||': '||_error_message,1000) ELSE NULL END,next_attempt_at=now()+make_interval(secs=>least(86400,60*power(2,least(q.attempts,10))::integer)),lease_until=NULL,updated_at=now() WHERE id=_id;
 RETURN jsonb_build_object('success',true,'id',_id,'status',_status,'idempotent',false);
END $$;


CREATE OR REPLACE FUNCTION portaria.claim_notifications(_limit integer) RETURNS SETOF portaria.notification_queue LANGUAGE sql SECURITY DEFINER SET search_path = portaria AS $$ SELECT * FROM portaria.reserve_notification_batch(least(greatest(_limit,1),20),300,false); $$;
CREATE OR REPLACE FUNCTION portaria.confirm_notification(_id uuid,_lease uuid,_success boolean,_message_id text,_error text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = portaria AS $$ SELECT coalesce((portaria.ack_notification(_id,_lease,CASE WHEN _success THEN 'sent' ELSE 'failed' END,_message_id,'bot_error',_error)->>'success')::boolean,false); $$;


COMMENT ON COLUMN portaria.notification_queue.is_test IS 'Isolated integration fixtures; excluded from normal bot reservation. Sent is provider acceptance, not delivery.';

-- ============================================================
-- STORAGE — buckets reais, privados; MIME é validado no servidor
-- ============================================================



-- Views: não existe.
-- Triggers de banco: não existe.
-- Realtime: não existe.
-- Policies UPDATE/DELETE em storage.objects: não existe; a imutabilidade operacional é intencional.
-- A tabela integration_state existe, está com RLS e sem policies de leitura para usuários;
-- o acesso é exclusivamente privilegiado no servidor.

COMMIT;
