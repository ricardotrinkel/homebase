// Roda junto com o painel offline: troca as escalas embutidas pelas novas e manda o painel recalcular.
(() => {
  const CANAL = 'escalas-embarque', E = window.__OFF;
  if (!E?.extras || !window.dash?.setParams) return;
  const dizer = (m) => window.postMessage({ canal: CANAL, para: 'botao', ...m }, '*');
  const valido = (p) => p && ['porto', 'linhas', 'consultado_em', 'fontes'].every((k) => typeof p[k] === 'string');
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.canal !== CANAL || e.data.para !== 'painel') return;
    if (e.data.tipo === 'escalas') {
      const atuais = E.extras.escalas || [];
      const novos = (e.data.portos || []).filter(valido).filter((p) => p.consultado_em > (atuais.find((a) => a.porto === p.porto)?.consultado_em || ''));
      if (novos.length) {
        E.extras.escalas = [...atuais.filter((a) => !novos.some((n) => n.porto === a.porto)), ...novos];
        window.dash.setParams({}); // recalcula riscos, navios e listas
      }
      dizer({ tipo: 'aplicado', portos: novos.length });
    }
    if (e.data.tipo === 'pedir-base') dizer({ tipo: 'base', cargas: window.dash.data('cargas').data });
  });
  dizer({ tipo: 'pronto' });
})();
