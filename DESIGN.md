# DESIGN — Portaria EFCSYS

Fonte: briefing do cliente (condomínio Port Saint John) + logo. Sem ColorBends.

## Paleta
| Papel | Claro | Escuro |
|---|---|---|
| Primária (marca, acentos) | #9A7866 | #D2AE97 |
| Primária forte (botão sólido, link) | #86624F | #D2AE97 |
| Fundo | #FAF8F6 | #181513 |
| Superfície | #FFFFFF | #24201D |
| Borda / secundária | #D2C9C1 | #49403A |
| Destaque suave | #F8E1CD | — |
| Texto | #302A26 | #F5EEE8 |

Contraste: texto branco sobre #9A7866 dá ~4,0:1 (abaixo de AA). Por isso botões sólidos e links usam `--primary-strong` (#86624F, ≥ 5:1); #9A7866 fica para acentos e ícones.

## Tipografia
Inter (variável, local via `@fontsource-variable`), 3 pesos: 400, 500, 600. Inter foi aprovada no briefing do cliente.

## Forma e movimento
Cartões com raio 12px, bordas finas em vez de sombra. Transições de 150–200 ms; `prefers-reduced-motion` desliga animações.

## Elemento memorável: a etiqueta de encomenda
Picote tracejado + faixa de código de barras. Aparece no recibo de retirada, no registro concluído e nas telas de sistema (404, erro, offline, sem acesso).

## Transição de login: persiana
7 faixas retas fecham em sequência (`transicoes-login.js`, tipo `persiana`), cores via `--transicao` e `--transicao-borda`.

## Assinatura
"by: efcsys" com link para https://www.efcsys.com e versão `v*.*.*`. Texto editável apenas pelo Administrador Master.
