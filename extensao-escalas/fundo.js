// Coordena a leitura dos sites. A tela da extensão e o botão no painel acompanham tudo pelo chrome.storage.
import { FONTES, valeTentar } from './leitura/fontes.js';
import { abrirJanela, lerFonte } from './leitura/navegador.js';
import { juntarPortos, mesclarPortos } from './leitura/portos.js';
import { agoraSP } from './leitura/datas.js';
import { verificarBase } from './verificador/base.js';

let rodando = false;

// Se o Chrome encerrou a extensão no meio de uma leitura, não deixa a tela esperando para sempre.
const pronto = (async () => {
  const { leitura } = await chrome.storage.local.get('leitura');
  if (leitura?.estado === 'rodando') await chrome.storage.local.set({ leitura: { ...leitura, estado: 'erro', atual: '', msg: 'A última leitura foi interrompida. Tente de novo.' } });
})();

async function atualizar() {
  if (rodando) return;
  rodando = true;
  let janela;
  const { leitura: anterior, portos } = await chrome.storage.local.get(['leitura', 'portos']);
  const l = { estado: 'rodando', inicio: agoraSP(), fim: '', msg: '', feitas: 0, total: FONTES.length, atual: '', fontes: anterior?.fontes || {} };
  const salvar = () => chrome.storage.local.set({ leitura: l });
  try {
    await salvar();
    janela = await abrirJanela();
    const leituras = {}, feitas = {};
    for (const f of FONTES) {
      l.atual = f.id;
      await salvar();
      const r = !valeTentar(f, feitas) ? { linhas: [], erro: 'Não tentei: as leituras anteriores deste site falharam.' } : await lerFonte(f, janela).catch((e) => ({ linhas: [], erro: 'Falha inesperada na leitura: ' + e.message }));
      const em = agoraSP();
      l.fontes[f.id] = {
        ok: !r.erro, em, erro: r.erro,
        ultimaBoa: r.erro ? l.fontes[f.id]?.ultimaBoa || '' : em,
        escalas: r.linhas.length, comGate: r.linhas.filter((x) => x.gate).length,
      };
      feitas[f.id] = !r.erro;
      if (!r.erro) leituras[f.id] = r.linhas;
      l.feitas++;
    }
    const novos = juntarPortos(leituras, agoraSP());
    if (novos.length) await chrome.storage.local.set({ portos: mesclarPortos(portos, novos) });
    const falhas = FONTES.length - Object.keys(leituras).length;
    l.estado = !novos.length ? 'erro' : falhas ? 'parcial' : 'ok';
    l.msg = !novos.length ? 'Nenhum site pôde ser lido. Confira a internet e tente de novo.' : falhas ? `${falhas} de ${FONTES.length} leituras falharam. Onde não houve outra fonte, ficou o dado anterior.` : '';
  } catch (e) {
    l.estado = 'erro';
    l.msg = 'Não foi possível concluir a leitura: ' + e.message;
  } finally {
    l.atual = '';
    l.fim = agoraSP();
    await salvar();
    if (janela) await chrome.windows.remove(janela.id).catch(() => {});
    rodando = false;
  }
}

const abrirTela = () => chrome.tabs.create({ url: chrome.runtime.getURL('tela.html') });
chrome.action.onClicked.addListener(abrirTela);

chrome.runtime.onMessage.addListener((m, _de, responder) => {
  (async () => {
    await pronto;
    if (m?.tipo === 'atualizar') atualizar(); // segue sozinho; o andamento vai para o storage
    // Guarda só o resultado da conferência, nunca as cargas da base.
    if (m?.tipo === 'verificar') {
      await chrome.storage.local.set({ base: verificarBase(m.cargas, { agora: agoraSP(), origem: 'Painel aberto no Chrome' }) });
      await abrirTela();
    }
    responder({ ok: true });
  })();
  return true;
});
