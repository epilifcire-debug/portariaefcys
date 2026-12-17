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
Administrador Master: no painel da Shard, defina `MASTER_PASSWORD` (e, se quiser, `MASTER_USERNAME`, `MASTER_EMAIL`, `MASTER_NAME`) e reinicie. Ao iniciar, se ainda não existir nenhum Master, o servidor cria o usuário (padrão `eric`). Depois do primeiro login, troque a senha e apague `MASTER_PASSWORD`.
Ou crie pela linha de comando (uma vez), com a `DATABASE_URL` configurada:
```
MASTER_PASSWORD='uma senha forte' npm run criar-master -- seu-email@exemplo.com eric "Eric Filipe"
```
Sem `MASTER_PASSWORD`, gera uma senha provisória e mostra uma única vez. Troque em Configurações > Minha senha.

## Variáveis (`.env.example`)
`DATABASE_URL`, `DATABASE_SSL`, `WHATSAPP_BOT_TOKEN`, `PORT`, `ANTHROPIC_API_KEY` (leitor de etiqueta; opcional, sem ela o leitor fica desligado) e `LABEL_MODEL` (opcional) e, no primeiro acesso, `MASTER_PASSWORD` (mais `MASTER_USERNAME`, `MASTER_EMAIL`, `MASTER_NAME`, opcionais). Nada vai para o navegador.

## Publicar (Shard Cloud)
Via GitHub + `Dockerfile` (porta em `PORT`, saúde em `/health`). O banco é privado: só apps da Shard o alcançam, então o teste real é feito depois do deploy.

## WhatsApp
O envio é feito pelo bot, em outro repositório e outro app da Shard: [portaria-bot](https://github.com/epilifcire-debug/portaria-bot) (mesmo `DATABASE_URL`). Aqui ficam a fila, o QR Code e o status (Master: Configurações > WhatsApp). A tabela de sessão/estado é criada por `db/04-whatsapp.sql` (o bot também a cria sozinho).
Todas as tabelas e funções ficam no esquema `portaria` (o banco `efcsys` da Shard é compartilhado, um esquema por app).
Bots externos continuam possíveis pela API da fila (`/api/public/whatsapp/queue/reserve|ack`, com dry-run).

## Como funciona
- Regras de negócio e permissões ficam nas funções SQL (`SECURITY DEFINER`); o servidor define o usuário da transação e confere o papel de cada rota.
- Perfis: porteiro, síndico, administrador master. Moradores não têm login.
- Senhas com scrypt; sessão de 14 dias; limite de 8 tentativas de login por 10 min por IP e usuário (em memória, instância única).
- Esqueci a senha: sem e-mail transacional, o síndico/administrador redefine em Usuários.

## Pendente
- Leitura da etiqueta por IA (a tela oferece o preenchimento manual).
- Conexão real do bot com o WhatsApp: só pode ser validada na Shard (ver repo do bot).
- Arquivos enviados e nunca finalizados (ex.: foto tirada e recebimento abandonado) ficam no banco; limpeza periódica não implementada.
