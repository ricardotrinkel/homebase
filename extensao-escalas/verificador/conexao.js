// Pergunta a cada site se ele responde, sem abrir janela nem ler escalas.
export async function testarSite(url, buscar = fetch) {
  const inicio = Date.now();
  try {
    const r = await buscar(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000) });
    r.body?.cancel().catch(() => {});
    const ms = Date.now() - inicio;
    if (r.ok) return { ok: true, ms, texto: `Responde (${(ms / 1000).toFixed(1).replace('.', ',')} s)` };
    if ([401, 403, 429].includes(r.status)) return { ok: false, ms, texto: `Recusou o teste (erro ${r.status}). A leitura em janela ainda pode funcionar.` };
    return { ok: false, ms, texto: `Com problema (erro ${r.status})` };
  } catch (e) {
    return { ok: false, ms: Date.now() - inicio, texto: e.name === 'TimeoutError' ? 'Não respondeu em 20 segundos' : 'Sem conexão: site fora do ar ou bloqueado na sua rede' };
  }
}
