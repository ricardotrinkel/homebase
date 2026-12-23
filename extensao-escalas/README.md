# Escalas de embarque

Extensão do Chrome que lê as escalas direto dos sites dos terminais e armadores, atualiza o HTML offline do painel de riscos de exportação e verifica a base de dados. Não passa pelo Claude nem envia dados para nenhum servidor.

Não faz parte do app Homebase: só mora no mesmo repositório, e o `.vercelignore` a deixa fora da publicação.

## Instalar

1. Baixe o repositório (**Code → Download ZIP**) e descompacte. Deixe a pasta `extensao-escalas` num lugar fixo: se ela sair de lá, a extensão para.
2. Abra `chrome://extensions` e ligue o **Modo do desenvolvedor**, no canto superior direito.
3. Clique em **Carregar sem compactação** e escolha a pasta `extensao-escalas`.
4. Abra o painel offline no Chrome. Se os botões novos não aparecerem ao lado de "Limpar filtros", ligue **Permitir acesso a URLs de arquivo** em **Detalhes** da extensão. O Chrome costuma já deixar esse acesso ligado.

Se o passo 2 ou 3 estiver bloqueado, a política da empresa não permite extensões próprias; peça a liberação ao TI. Para atualizar a versão, troque os arquivos da pasta e clique em recarregar em `chrome://extensions`.

## Usar

**No painel offline.** Gere o arquivo no painel (**Gerar HTML offline**) e abra-o no Chrome. O nome precisa continuar no formato `Painel Exportação….html`. Arquivos antigos, `Riscos de embarque offline….html`, também funcionam.

- **Atualizar direto dos sites:** abre uma janela, lê os sites um a um, fecha a janela e recalcula os riscos. Não feche nem minimize essa janela durante a leitura.
- **Verificar base e sites:** confere as cargas do painel e abre a tela da extensão.

Ao reabrir o painel, a última leitura guardada entra sozinha, se for mais nova que a do arquivo.

**Na tela da extensão** (ícone na barra do Chrome):

- **Atualizar escalas:** mostra, por fonte, data e hora da última leitura, da última leitura boa e o motivo da falha.
- **Testar conexão:** pergunta a cada site se ele responde.
- **Verificar arquivo:** confere a planilha `.xlsb` (aba `BASE DE DADOS`) ou o HTML offline. Com o HTML, também dá para baixar uma cópia com as escalas novas, sem o passo 4 da instalação.

## O que o verificador aponta

- **Base desatualizada:** mais de 24 horas desde a última atualização.
- **Campos vazios:** unidade, regional, destino, data do planner e volume em todas as cargas; porto, armador, gate, draft e ETS nas que já têm navio.
- **Datas incoerentes:** gate ou draft depois do ETS, draft depois do gate, carregamento planejado para depois do gate, gate-in antes da nota, nota ou gate-in no futuro, navio que já saiu com carga sem gate-in, datas inválidas e gates diferentes para o mesmo navio e porto.

## Limites

- Só as escalas mudam. Notas, gate-in e navios nomeados continuam os da base.
- O painel online não é atualizado pela extensão; ele tem o próprio botão.
- CMA CGM, MSC, ONE e Hapag-Lloyd não são lidos diretamente. Esses navios aparecem quando o terminal ou a Maersk os publica.
- Se um site mudar de layout, a fonte aparece como falha e o porto mantém o dado anterior, quando não há outra fonte. O ajuste é em `leitura/fontes.js`.

## Privacidade

A extensão só tem acesso aos seis sites da lista em `manifest.json` e aos arquivos do painel offline. Guarda no Chrome as escalas públicas e o resultado da verificação, com até 8 números de carga de exemplo por problema. As cargas da base não são guardadas.

## Testes

`npm test`, na raiz, roda os testes sem navegador. O teste de ponta a ponta usa sites e painel fictícios e precisa do Playwright e do openssl:

```
node extensao-escalas/tests/navegador.mjs
```
