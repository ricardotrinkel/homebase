import { FONTES, rotulo } from './leitura/fontes.js';
import { agoraSP, horas, mostrar } from './leitura/datas.js';
import { cargasDaPlanilha, verificarBase } from './verificador/base.js';
import { cargasDoPainel, painelComEscalas } from './verificador/painel.js';
import { testarSite } from './verificador/conexao.js';

const $ = (id) => document.getElementById(id);
const el = (tag, texto = '', classe = '') => { const e = document.createElement(tag); e.textContent = texto; if (classe) e.className = classe; return e; };
const conexao = {};
let leitura = null, base = null, painel = null;

function desenharFontes() {
  $('fontes').replaceChildren(...FONTES.map((f) => {
    const x = leitura?.fontes?.[f.id], tr = el('tr'), c = conexao[f.id];
    const situacao = el('td');
    if (leitura?.estado === 'rodando' && leitura.atual === f.id) situacao.append(el('span', 'Lendo…'));
    else if (!x) situacao.append(el('span', 'Ainda não lida'));
    else {
      situacao.append(el('span', `${mostrar(x.em)} · ${x.ok ? 'lida' : 'falhou'}`, x.ok ? 'ok data' : 'erro data'));
      if (x.erro) situacao.append(el('span', x.erro, 'falha'));
    }
    tr.append(el('td', rotulo(f)), situacao, el('td', mostrar(x?.ultimaBoa), 'data'), el('td', x?.ok ? String(x.escalas) : '—', 'n'), el('td', x?.ok && f.temGate ? String(x.comGate) : '—', 'n'), el('td', c?.texto || '—', c ? (c.espera ? '' : c.ok ? 'ok' : 'erro') : ''));
    return tr;
  }));
  $('atualizar').disabled = leitura?.estado === 'rodando';
}

function desenharResumo() {
  const l = leitura, p = $('resumo');
  if (!l) p.textContent = 'Os sites ainda não foram lidos neste computador.';
  else if (l.estado === 'rodando') p.textContent = `Lendo os sites: ${l.feitas} de ${l.total}.`;
  else {
    const boas = Object.values(l.fontes).map((x) => x.ultimaBoa).filter(Boolean).sort(), h = boas.length ? Math.round(horas(agoraSP()) - horas(boas.at(-1))) : 0;
    p.textContent = `Última leitura em ${mostrar(l.fim || l.inicio)}. ${l.msg || 'Todas as fontes responderam.'}${h > 24 ? ' As escalas têm mais de 24 horas: atualize antes de decidir.' : ''}`;
  }
}

function desenharBase() {
  const alvo = $('base');
  alvo.replaceChildren();
  if (!base) return;
  const total = `${base.total.toLocaleString('pt-BR')} cargas marítimas`;
  const erros = base.achados.filter((a) => a.nivel === 'erro').length;
  alvo.append(el('p', `${base.origem}: ${total}, base de ${mostrar(base.baseEm)}. Verificada em ${mostrar(base.em)}.`));
  if (!erros) alvo.append(el('p', base.achados.length ? 'Nenhum erro. Há pontos de atenção abaixo.' : 'Nenhum problema encontrado.', 'ok'));
  if (!base.achados.length) return;
  const t = el('table'), cab = t.createTHead().insertRow(), corpo = t.createTBody();
  cab.append(el('th', 'Gravidade'), el('th', 'O que foi encontrado'), el('th', 'Cargas', 'n'), el('th', 'Exemplos'));
  for (const a of [...base.achados].sort((x, y) => (x.nivel === 'aviso') - (y.nivel === 'aviso'))) {
    const tr = corpo.insertRow();
    tr.append(el('td', a.nivel === 'erro' ? 'Erro' : 'Atenção', a.nivel), el('td', a.titulo), el('td', a.n ? a.n.toLocaleString('pt-BR') : '—', 'n'), el('td', a.exemplos.join(', ') + (a.n > a.exemplos.length ? '…' : ''), 'exemplos'));
  }
  const r = el('div', '', 'rolagem');
  r.append(t);
  alvo.append(r);
}

const avisoBase = (t) => { $('base-aviso').textContent = t; $('base-aviso').hidden = !t; };

$('atualizar').addEventListener('click', () => { $('atualizar').disabled = true; chrome.runtime.sendMessage({ tipo: 'atualizar' }); });

$('testar').addEventListener('click', async () => {
  $('testar').disabled = true;
  FONTES.forEach((f) => { conexao[f.id] = { espera: true, texto: 'Testando…' }; });
  desenharFontes();
  const feitos = {}; // as páginas da Maersk são do mesmo site: um teste vale para todas
  await Promise.all(FONTES.map(async (f) => {
    conexao[f.id] = await (feitos[new URL(f.url()).host] ||= testarSite(f.url()));
    desenharFontes();
  }));
  $('testar').disabled = false;
});

$('escolher').addEventListener('click', () => $('arquivo').click());
$('arquivo').addEventListener('change', async () => {
  const a = $('arquivo').files[0];
  $('arquivo').value = '';
  if (!a) return;
  avisoBase('Lendo o arquivo…');
  painel = null;
  try {
    const planilha = /\.xlsb$/i.test(a.name), html = planilha ? '' : await a.text();
    const cargas = planilha ? await cargasDaPlanilha(await a.arrayBuffer()) : cargasDoPainel(html);
    base = verificarBase(cargas, { agora: agoraSP(), origem: a.name });
    if (!planilha) painel = { nome: a.name, html };
    await chrome.storage.local.set({ base });
    avisoBase('');
  } catch (e) { base = null; avisoBase('Não consegui verificar: ' + e.message); }
  $('baixar').hidden = !painel;
  desenharBase();
});

$('baixar').addEventListener('click', async () => {
  const { portos } = await chrome.storage.local.get('portos');
  if (!portos?.length) { avisoBase('Ainda não há escalas lidas. Clique em “Atualizar escalas” antes.'); return; }
  avisoBase('');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([painelComEscalas(painel.html, portos)], { type: 'text/html' }));
  a.download = painel.nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
});

chrome.storage.onChanged.addListener((m) => {
  if (m.leitura) { leitura = m.leitura.newValue; desenharFontes(); desenharResumo(); }
  if (m.base) { base = m.base.newValue; desenharBase(); }
});
({ leitura = null, base = null } = await chrome.storage.local.get(['leitura', 'base']));
desenharFontes(); desenharResumo(); desenharBase();
$('permissao').hidden = await chrome.extension.isAllowedFileSchemeAccess();
