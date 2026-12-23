// Teste de ponta a ponta no Chromium, com sites e painel fictícios. Todo endereço é desviado para um servidor local,
// então nenhum site real é acessado. Precisa do Playwright e do openssl:
//   node extensao-escalas/tests/navegador.mjs [pasta para as imagens]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { FONTES } from '../leitura/fontes.js';
import { criarXlsb, paginaFicticia, painelFicticio } from './apoio.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ext = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, ''), pasta = mkdtempSync(join(tmpdir(), 'escalas-')), imagens = process.argv[2];
const pedidos = [];
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=teste', '-keyout', join(pasta, 'chave.pem'), '-out', join(pasta, 'cert.pem')], { stdio: 'ignore' });
const servidor = createServer({ key: readFileSync(join(pasta, 'chave.pem')), cert: readFileSync(join(pasta, 'cert.pem')) }, (req, res) => {
  pedidos.push(req.headers.host);
  const html = paginaFicticia(`https://${req.headers.host}${req.url}`);
  if (!html) { req.socket.destroy(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const nav = await chromium.launchPersistentContext(join(pasta, 'perfil'), {
  // Sem UTF-8 no ambiente, o Chromium não abre arquivos com acento no nome.
  env: { ...process.env, LC_ALL: 'C.UTF-8' },
  channel: 'chromium', headless: true, ignoreHTTPSErrors: true, viewport: { width: 1180, height: 1000 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=MAP * 127.0.0.1:${servidor.address().port}`],
});
try {
  const sw = nav.serviceWorkers()[0] || await nav.waitForEvent('serviceworker'), id = new URL(sw.url()).host;

  const arquivo = join(pasta, 'Painel Exportação 2026-01-01.html');
  writeFileSync(arquivo, painelFicticio(30));
  const painel = await nav.newPage();
  await painel.goto(pathToFileURL(arquivo).href);
  // O Mac pode gravar o acento decomposto, e os arquivos com o nome antigo continuam valendo.
  for (const nome of ['Painel Exportação 2026-01-02.html'.normalize('NFD'), 'Painel Exportação (1).html', 'Riscos de embarque offline 2026-01-01.html']) {
    const outro = join(pasta, nome), aba = await nav.newPage();
    writeFileSync(outro, painelFicticio(30));
    await aba.goto(pathToFileURL(outro).href);
    await aba.getByRole('button', { name: 'Atualizar direto dos sites' }).waitFor({ timeout: 5000 });
    await aba.close();
  }
  await painel.getByRole('button', { name: 'Atualizar direto dos sites' }).click();
  await painel.getByText(/Lendo os sites: [1-9]/).waitFor({ timeout: 60000 });
  await painel.getByText(/Escalas atualizadas em/).waitFor({ timeout: 240000 });
  const saida = await painel.locator('#saida').textContent();
  assert.match(saida, /PARANAGUA=NAVIO TESTE/);
  assert.match(saida, /NAVEGANTES=NAVIO TESTE DELTA/);
  assert.match(saida, /ITAJAI=NAVIO TESTE ECO/);
  assert.match(saida, /SALVADOR=MANTIDO/, 'porto sem leitura mantém o dado anterior');
  assert.doesNotMatch(saida, /ANTIGO/);
  assert.equal(nav.pages().filter((p) => p.url().startsWith('https')).length, 0, 'a janela de leitura fecha sozinha');

  const { leitura, portos } = await sw.evaluate(() => chrome.storage.local.get(['leitura', 'portos']));
  assert.equal(leitura.estado, 'parcial');
  assert.deepEqual(Object.keys(leitura.fontes).filter((k) => !leitura.fontes[k].ok), ['BTP', 'M:SALVADOR']);
  assert.match(leitura.fontes.BTP.erro, /não abriu/);
  assert.match(leitura.fontes['M:SALVADOR'].erro, /bloqueou/);
  assert.equal(portos.find((p) => p.porto === 'SANTOS').fontes, 'Santos Brasil e Maersk');
  assert.ok(FONTES.every((f) => leitura.fontes[f.id].em));

  await painel.reload();
  await painel.waitForFunction(() => document.querySelector('#saida').textContent.includes('PARANAGUA=NAVIO TESTE'), null, { timeout: 5000 });

  const [tela] = await Promise.all([nav.waitForEvent('page'), painel.getByRole('button', { name: 'Verificar base e sites' }).click()]);
  await tela.getByText(/Base desatualizada/).waitFor();
  await tela.getByText('Unidade em branco').waitFor();
  await tela.getByText('Carregamento planejado para depois do gate').waitFor();
  assert.equal(new URL(tela.url()).host, id);
  await tela.getByRole('button', { name: 'Testar conexão' }).click();
  await tela.waitForFunction(() => !document.querySelector('#testar').disabled, null, { timeout: 60000 });
  if (imagens) { await tela.screenshot({ path: join(imagens, 'tela.png'), fullPage: true }); await tela.emulateMedia({ colorScheme: 'dark' }); await tela.screenshot({ path: join(imagens, 'tela-escura.png'), fullPage: true }); }

  await tela.locator('#arquivo').setInputFiles(arquivo);
  const [baixado] = await Promise.all([tela.waitForEvent('download'), tela.getByRole('button', { name: /Baixar painel/ }).click()]);
  const copia = await nav.newPage();
  await baixado.saveAs(join(pasta, 'copia.html'));
  await copia.goto(pathToFileURL(join(pasta, 'copia.html')).href);
  assert.match(await copia.locator('#saida').textContent(), /PARANAGUA=NAVIO TESTE/);

  await tela.locator('#arquivo').setInputFiles({ name: 'base.xlsb', mimeType: 'application/octet-stream', buffer: Buffer.from(criarXlsb([['Carga', 'NM_NAVIO']])) });
  await tela.getByText(/está sem as colunas/).waitFor();

  // accounts.google.com é chamado pelo próprio Chromium ao abrir.
  const permitidos = new Set(['accounts.google.com', ...FONTES.map((f) => new URL(f.url()).host)]);
  assert.deepEqual([...new Set(pedidos)].filter((h) => !permitidos.has(h)), [], 'nenhum outro endereço é acessado');
  console.log('Tudo certo no Chromium', nav.browser()?.version() || '');
} finally { await nav.close(); servidor.close(); }
