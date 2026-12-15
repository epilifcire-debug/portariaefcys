# Portaria EFCSYS

Controle de encomendas da portaria do condomínio. React + Vite (PWA) e API Node (Express) sobre o **Postgres da Shard Cloud** (sem Supabase). Login próprio com sessão por cookie httpOnly; fotos e assinaturas ficam no próprio banco.

## Rodar
```
npm install
npm run dev:demo       # modo demonstração, dados fictícios, sem servidor
npm run build:preview  # arquivo único navegável em dist-preview/index.html
npm run build && npm start   # app real (precisa de DATABASE_URL)
npm test               # bot/dry-run sempre; fluxo completo se TEST_DATABASE_URL apontar para um banco com o esquema
```

## Banco (Postgres da Shard)
Rode no banco, nesta ordem, com o usuário dono: `db/01-schema.sql`, `db/02-sistema.sql`, `db/03-seed-predio.sql` (prédio e 48 unidades, obrigatório) e `db/04-whatsapp.sql` (sessão do WhatsApp).
Depois crie o Administrador Master (uma vez), com a `DATABASE_URL` configurada:
```
MASTER_PASSWORD='uma senha forte' npm run criar-master -- epilif.cire@gmail.com eric "Eric Filipe"
```
Sem `MASTER_PASSWORD`, gera uma senha provisória e mostra uma única vez. Troque em Configurações > Minha senha.

## Variáveis (`.env.example`)
`DATABASE_URL`, `DATABASE_SSL`, `WHATSAPP_BOT_TOKEN`, `PORT`, `MODE`, `SEND_ENABLED`. Nada vai para o navegador.

## Publicar (Shard Cloud)
Via GitHub + `Dockerfile` (porta em `PORT`, saúde em `/health`). O banco é privado: só apps da Shard o alcançam, então o teste real é feito depois do deploy.

## WhatsApp (bot na Shard, mesmo repositório e mesma imagem)
- `MODE=bot` em um segundo app da Shard (mesmo repo/Dockerfile, mesmas `DATABASE_URL`), ou `MODE=all` para rodar site e bot juntos.
- O bot lê a fila direto do banco, envia 1 mensagem a cada 3–7 s e confirma cada envio. A sessão fica no Postgres (`whatsapp_auth`): deploy e reinício não pedem novo QR.
- Conectar: entre como Master, Configurações > WhatsApp, escaneie o QR (WhatsApp > Aparelhos conectados).
- `SEND_ENABLED=false` (padrão): só conecta. Ligue `true` depois de testar. Use chip dedicado: Baileys é não oficial e há risco de banimento.
- Bots externos continuam possíveis pela API da fila (`/api/public/whatsapp/queue/reserve|ack`, com dry-run).

## Como funciona
- Regras de negócio e permissões ficam nas funções SQL (`SECURITY DEFINER`); o servidor define o usuário da transação e confere o papel de cada rota.
- Perfis: porteiro, síndico, administrador master. Moradores não têm login.
- Senhas com scrypt; sessão de 14 dias; limite de 8 tentativas de login por 10 min por IP e usuário (em memória, instância única).
- Esqueci a senha: sem e-mail transacional, o síndico/administrador redefine em Usuários.

## Pendente
- Leitura da etiqueta por IA (a tela oferece o preenchimento manual).
- Conexão real do bot com o WhatsApp: o ciclo de envio foi testado com WhatsApp simulado e fila real; a conexão por QR só pode ser validada na Shard.
- Arquivos enviados e nunca finalizados (ex.: foto tirada e recebimento abandonado) ficam no banco; limpeza periódica não implementada.
