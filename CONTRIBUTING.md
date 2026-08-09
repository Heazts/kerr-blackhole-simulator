# Contribuindo

## Antes de alterar

Leia [AUDIT.md](AUDIT.md), [ARCHITECTURE.md](ARCHITECTURE.md) e o documento do
domínio tocado. Preserve mudanças locais não relacionadas.

## Fidelidade

Toda grandeza ou efeito novo deve registrar:

1. equação/modelo e referência primária;
2. unidades e sistema de coordenadas;
3. referencial do observador/emissor;
4. domínio de validade e casos-limite;
5. nota A–E e rótulo `FUND.`, `APROX` ou `VISUAL`;
6. erro esperado e teste independente.

Uma fórmula exata dentro de uma cadeia aproximada não torna a saída exata.

## Verificação

No Windows use `npm.cmd` se a política do PowerShell bloquear `npm.ps1`.

```text
npm.cmd run check
npm.cmd test
npm.cmd run check:glsl
npm.cmd run check:render
npm.cmd run check:app
```

Mudanças de shader precisam das três verificações de browser. Mudanças de UI
precisam de desktop, 390 px, teclado e inspeção de console. Mudanças de física
precisam de casos analíticos, conservação/invariância e variação de passo.

## Segurança e robustez

- entrada persistida passa pelo schema;
- números externos precisam ser finitos e limitados;
- não exponha servidor dev fora de loopback por padrão;
- capture memória/limites antes de alocar;
- não injete entrada externa em `innerHTML`;
- falha deve restaurar estado em `finally`.

## Acessibilidade

Use elementos semânticos, nome acessível, foco visível e estado ARIA. Respeite
zoom e `prefers-reduced-motion`. Em telas estreitas, painéis não podem se cobrir.

## Commits

Mantenha patches pequenos por risco: robustez, UI, render e física profunda em
commits separados. Documente resultados medidos; não atualize números de
benchmark sem repetir o procedimento de [PERFORMANCE.md](PERFORMANCE.md).
