SET search_path = portaria;
-- Portaria EFCSYS — seed mínimo obrigatório
-- Execute depois de 01-schema.sql e 02-sistema.sql (obrigatório: cria o prédio e as 48 unidades).
-- Não contém moradores, recebimentos, telefones, usuários fictícios ou credenciais.

BEGIN;

WITH building_seed AS (
  INSERT INTO portaria.building (singleton, name, address_number, signature)
  VALUES (true, 'Port Saint John', '508', 'by: efcsys')
  ON CONFLICT (singleton) DO UPDATE SET
    name = EXCLUDED.name,
    address_number = EXCLUDED.address_number
  RETURNING id
), floors AS (
  SELECT generate_series(1, 12) AS floor
), positions AS (
  SELECT generate_series(1, 4) AS position
)
INSERT INTO portaria.units (building_id, apartment, floor, position)
SELECT
  building_seed.id,
  (floors.floor * 100 + positions.position)::text,
  floors.floor,
  positions.position
FROM building_seed
CROSS JOIN floors
CROSS JOIN positions
ON CONFLICT DO NOTHING;

COMMIT;

-- Resultado obrigatório em um banco vazio:
-- - 1 prédio: Port Saint John, endereço nº 508, assinatura inicial "by: efcsys".
-- - 48 unidades: 101–104, 201–204, ..., 1201–1204.
-- - 508 nunca é inserido como apartamento.
--
-- Conferência segura, sem expor dados pessoais:
-- SELECT count(*) AS total_unidades,
--        count(DISTINCT apartment) AS apartamentos_distintos,
--        min(floor) AS primeiro_andar,
--        max(floor) AS ultimo_andar
-- FROM portaria.units;
-- Esperado: 48, 48, 1, 12.
--
-- Demais seeds:
-- - Perfis e papéis de usuários: não existe seed. Criar o Master com `npm run criar-master` (ver README).
--   bootstrap_master uma única vez pelo fluxo administrativo documentado em 08.
-- - Moradores: não existe seed. Cadastrar pela tela com Síndico ou Admin Master.
-- - integration_state: não existe seed; a tabela real está vazia.
-- - Recebimentos, retiradas, comprovantes, auditoria, fila e uploads: não existe seed.
-- - Dados demonstrativos antigos não devem ser importados para produção.
