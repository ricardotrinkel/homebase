// Junta as fontes de cada porto no formato que o painel já usa:
// navio|viagem|chegada|atracação|saída|gate|gate do armador|draft|X se omitida|fontes
import { FONTES } from './fontes.js';
import { horas } from './datas.js';

// O terminal vem antes do armador: o gate dele é o que vale.
export const ORDEM = {
  PARANAGUA: ['TCP', 'M:PARANAGUA'], SANTOS: ['BTP', 'SB', 'M:SANTOS'], NAVEGANTES: ['PNV'], ITAPOA: ['M:ITAPOA'],
  ITAJAI: ['ITJ', 'M:ITAJAI'], 'RIO GRANDE': ['M:RIO GRANDE'], SALVADOR: ['M:SALVADOR'],
};
const LETRA = { TCP: 'T', BTP: 'B', SB: 'S', PNV: 'P', ITJ: 'I' };
const curta = (s) => (s ? s.slice(2, 4) + s.slice(5, 7) + s.slice(8, 10) + s.slice(11, 13) + s.slice(14, 16) : '');
const omitida = (s) => /omit|cancel/i.test(s || '');
const limpo = (s) => String(s || '').replace(/[|\s]+/g, ' ').trim();

// leituras: { idDaFonte: linhas } só com as fontes que responderam. Porto sem nenhuma fonte fica de fora.
export function juntarPortos(leituras, agora) {
  const inicio = horas(agora) - 48, fim = inicio + 1128; // de 2 dias atrás até 45 dias à frente
  const saida = [];
  for (const [porto, ids] of Object.entries(ORDEM)) {
    const lidas = ids.filter((id) => leituras[id]);
    if (!lidas.length) continue;
    const escalas = [];
    for (const id of lidas) {
      const letra = LETRA[id] || 'M';
      for (const r of leituras[id]) {
        const ref = r.eta || r.etb;
        if (!ref || horas(r.ets || ref) < inicio || horas(ref) > fim) continue;
        const e = escalas.find((x) => x.n === r.n && x.x === omitida(r.s) && Math.abs(horas(x.eta) - horas(ref)) < 120);
        if (!e) { escalas.push({ n: r.n, v: r.v, eta: ref, etb: r.etb, ets: r.ets, gate: r.gate, armador: '', draft: r.draft, x: omitida(r.s), f: letra }); continue; }
        if (!e.f.includes(letra)) e.f += letra;
        e.etb ||= r.etb; e.ets ||= r.ets; e.draft ||= r.draft;
        if (!e.gate) e.gate = r.gate;
        else if (r.gate && r.gate !== e.gate) e.armador ||= r.gate;
      }
    }
    saida.push({
      porto, consultado_em: agora,
      fontes: lidas.map((id) => FONTES.find((f) => f.id === id).nome).join(', ').replace(/, ([^,]*)$/, ' e $1'),
      linhas: escalas.sort((a, b) => (a.eta < b.eta ? -1 : 1))
        .map((e) => [limpo(e.n), limpo(e.v), curta(e.eta), curta(e.etb), curta(e.ets), curta(e.gate), curta(e.armador), curta(e.draft), e.x ? 'X' : '', e.f].join('|')).join('\n'),
    });
  }
  return saida;
}

// Quem não foi lido agora mantém o que já tinha.
export const mesclarPortos = (antes, novos) => [...(antes || []).filter((p) => !novos.some((n) => n.porto === p.porto)), ...novos];
