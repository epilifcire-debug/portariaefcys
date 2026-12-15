# Portaria EFCSYS

Controle de encomendas da portaria do condomínio. React + Vite (PWA) com API Node (Express) e Supabase (Postgres, Auth, Storage).

## Rodar
```
npm install
npm run dev            # sem VITE_SUPABASE_URL roda em modo demonstração (dados fictícios)
npm run build && npm start
npm run build:preview  # arquivo único navegável em dist-preview/index.html
npm test
```

## Configurar (modo real)
1. Crie um projeto Supabase e rode, nesta ordem, no SQL Editor: `supabase/01-banco-de-dados.sql`, `supabase/03-usuarios-e-reenvio.sql` (o `02-dados-exemplo.sql` é opcional, só para testes).
2. Auth: crie epilif.cire@gmail.com (Auto Confirm) e rode `supabase/04-admin-master-eric.sql` para virar Administrador Master.
3. Copie `.env.example` para `.env` e preencha as variáveis (nomes em `.env.example`). A chave `SUPABASE_SERVICE_ROLE_KEY` e o `WHATSAPP_BOT_TOKEN` ficam só no servidor.
4. Em Auth, desative "Confirm email" se quiser cadastro sem confirmação.

## Publicar (Shard Cloud)
Via GitHub + `Dockerfile` (porta em `PORT`, saúde em `/health`). Defina as variáveis no painel; `VITE_*` entram no build.

## Pendente nesta fase
- Leitura da etiqueta por IA (a tela oferece o preenchimento manual).
- Envio real de WhatsApp: a fila existe (`/api/public/whatsapp/queue/reserve|ack`, com dry-run), o envio fica desligado.
