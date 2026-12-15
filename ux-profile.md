# Perfil UX — Portaria EFCSYS
- Público: porteiros (celular, uso rápido, em pé), síndico e administrador (desktop/celular).
- Padrões de página: lista (encomendas, histórico, moradores, usuários), formulário (novo recebimento), painel (início), configurações.
- Layout: menu lateral ≥ 900px; gaveta no celular. Sem overflow de 375px a 1280px; alvos de toque ≥ 44px.
- Estados cobertos: carregando (esqueleto após 150 ms), vazio com ação, erro com tentar de novo, offline, sem permissão, sucesso.
- Formulários: validação ao sair do campo, rótulo sempre visível, envio rola até o primeiro erro.
- Ações destrutivas (cancelar encomenda) exigem motivo.
- Tema claro/escuro; acessibilidade AA; sem efeitos decorativos em loop.
- Telas de sistema: 404, erro, offline, atualização do PWA, todas com a identidade do app.
