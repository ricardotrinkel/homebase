// Coloca no painel offline os botões que falam com a extensão.
(() => {
  const CANAL = 'escalas-embarque', filtros = document.querySelector('#filtros');
  if (!filtros || document.querySelector('#esc-atualizar')) return;
  const botao = (id, texto) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'rx-btn'; b.textContent = texto; filtros.append(b); return b; };
  const atualizar = botao('esc-atualizar', 'Atualizar direto dos sites'), verificar = botao('esc-verificar', 'Verificar base e sites');
  const aviso = document.createElement('div');
  aviso.className = 'rx-st'; aviso.id = 'esc-aviso'; aviso.setAttribute('role', 'status'); aviso.hidden = true;
  filtros.after(aviso);
  document.querySelectorAll('[data-offline]').forEach((e) => { e.lastChild.textContent = e.lastChild.textContent.replace('Os dados não se atualizam.', 'As escalas se atualizam pela extensão; as cargas continuam as da base.'); });

  const dizer = (m) => window.postMessage({ canal: CANAL, para: 'painel', ...m }, '*');
  const mostrar = (t) => { aviso.textContent = t; aviso.hidden = !t; };
  const hora = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}`;
  const enviar = async () => dizer({ tipo: 'escalas', portos: (await chrome.storage.local.get('portos')).portos || [] });
  // Depois que a extensão é atualizada, a página antiga perde a ligação com ela.
  const pedir = async (m) => { try { await chrome.runtime.sendMessage(m); } catch { atualizar.disabled = false; mostrar('A extensão foi recarregada. Atualize esta página (F5) e tente de novo.'); } };

  let pedido = false;
  const andamento = (l) => {
    atualizar.disabled = l?.estado === 'rodando';
    if (!l) return;
    if (l.estado === 'rodando') mostrar(`Lendo os sites: ${l.feitas} de ${l.total}. Deixe a janela de leitura aberta; ela fecha sozinha.`);
    else if (pedido) { pedido = false; mostrar(l.estado === 'erro' ? l.msg : `Escalas atualizadas em ${hora(l.fim)}. ${l.msg}`); enviar(); }
  };
  chrome.storage.onChanged.addListener((m) => { if (m.leitura) { if (m.leitura.newValue?.estado === 'rodando') pedido = true; andamento(m.leitura.newValue); } });
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.canal !== CANAL || e.data.para !== 'botao') return;
    if (e.data.tipo === 'base') pedir({ tipo: 'verificar', cargas: e.data.cargas });
  });
  atualizar.addEventListener('click', () => { atualizar.disabled = true; pedido = true; mostrar('Abrindo os sites…'); pedir({ tipo: 'atualizar' }); });
  verificar.addEventListener('click', () => dizer({ tipo: 'pedir-base' }));
  // Ao abrir o painel, já entra com a última leitura guardada, se ela for mais nova que a do arquivo.
  enviar();
  chrome.storage.local.get('leitura').then(({ leitura }) => { if (leitura?.estado === 'rodando') { pedido = true; andamento(leitura); } });
})();
