// Abre cada página numa janela à parte, espera os dados aparecerem e devolve as linhas.
import { conferir } from './fontes.js';

const ESPERA = 1300, LIMITE = 35000, PACIENCIA = 12000; // PACIENCIA: quanto esperar por uma página que não abre ou que pede verificação
const BLOQUEIO = /captcha|access denied|are you human|não sou um robô|unusual traffic|acesso negado/i;
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Roda dentro da página do site: só lê o que está na tela e, quando preciso, troca de guia ("Esperados").
function lerPagina(clicar) {
  const t = (e) => (e.innerText ?? e.textContent ?? '').trim();
  if (clicar && !window.__escalasClicou) {
    const alvo = [...document.querySelectorAll('a,button,li,span,div,label,[role=tab]')].find((e) => t(e) === clicar && ![...e.children].some((f) => t(f) === clicar));
    if (!alvo) return { tabelas: [], texto: '', aviso: (document.body?.innerText || '').slice(0, 3000) };
    alvo.click();
    window.__escalasClicou = true;
    return { tabelas: [], texto: '', aviso: '' }; // a leitura vem na próxima volta, com a guia já trocada
  }
  return {
    tabelas: [...document.querySelectorAll('[role=grid],table')].map((g) => [...g.querySelectorAll('tr,[role=row]')].map((l) => [...l.querySelectorAll('td,[role=gridcell]')].map((c) => t(c).replace(/\s+/g, ' ')))),
    texto: document.querySelector('main')?.innerText || '',
    aviso: (document.body?.innerText || '').slice(0, 3000),
  };
}

export async function abrirJanela() {
  const j = await chrome.windows.create({ url: 'about:blank', focused: false, width: 1280, height: 860 });
  return { id: j.id, inicial: j.tabs?.[0]?.id };
}

export async function lerFonte(fonte, janela) {
  let aba;
  try { aba = await chrome.tabs.create({ windowId: janela.id, url: fonte.url(), active: true }); }
  catch { return { linhas: [], erro: 'A janela de leitura foi fechada antes do fim.' }; }
  const inicio = Date.now(), demorou = () => Date.now() - inicio > PACIENCIA;
  let antes = -1, ultimo = { linhas: [], erro: 'O site não abriu. Ele pode estar fora do ar ou bloqueado na sua rede.' }, bruto;
  try {
    while (Date.now() - inicio < LIMITE) {
      await pausa(ESPERA);
      let aberta;
      try { aberta = await chrome.tabs.get(aba.id); } catch { return { linhas: [], erro: 'A janela de leitura foi fechada antes do fim.' }; }
      try { bruto = (await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: lerPagina, args: [fonte.clicar || ''] }))[0]?.result; }
      catch { if (aberta.status === 'complete' && demorou()) break; continue; }
      if (!bruto) continue;
      ultimo = conferir(fonte, fonte.extrair(bruto));
      if (ultimo.linhas.length && ultimo.linhas.length === antes) return ultimo; // duas leituras iguais: terminou de carregar
      antes = ultimo.linhas.length;
      if (!antes && demorou() && BLOQUEIO.test(bruto.aviso)) return { linhas: [], erro: 'O site bloqueou a leitura automática e pediu uma verificação.' };
    }
    return ultimo;
  } finally { await chrome.tabs.remove(aba.id).catch(() => {}); }
}
