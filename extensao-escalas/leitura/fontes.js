// Os sites lidos: endereço, o que clicar e como transformar a página em linhas.
// Cada linha: n navio, v viagem, eta chegada, etb atracação, ets saída, gate, draft, s situação.
// Se um site mudar de layout, o ajuste é aqui.
import { agoraSP, dataBr, dataEn } from './datas.js';

const nome = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
const linhasDe = (tabelas, colunas) => tabelas.flat().filter((c) => c.length >= colunas);

// Lê o texto da Maersk, que vem em blocos "Vessel/Voyage" com rótulo numa linha e valor na seguinte.
export function lerMaersk({ texto }) {
  return texto.split(/Vessel\/Voyage\n/).slice(1).map((bloco) => {
    const l = bloco.split('\n').map((x) => x.trim()).filter(Boolean);
    const data = (rotulo) => { const i = l.indexOf(rotulo); return i < 0 ? '' : dataEn(l[i + 1]); };
    return { n: nome(l[0]), v: (l[1] || '').split('|').pop().trim(), eta: data('Arrival'), ets: data('Departure'), gate: data('Container gate-in'), draft: data('Shipping Instructions') };
  });
}

const maersk = (porto, geo) => ({
  id: 'M:' + porto, nome: 'Maersk', portos: [porto], temGate: true,
  url: () => `https://www.maersk.com/schedules/portCalls?portGeoId=${geo}&fromDate=${agoraSP().slice(0, 10)}&numberOfDays=42`,
  extrair: lerMaersk,
});

export const FONTES = [
  {
    id: 'TCP', nome: 'TCP', portos: ['PARANAGUA'], temGate: true,
    url: () => 'https://portal.tcp.com.br/publico/programacao/navios',
    extrair: ({ tabelas }) => linhasDe(tabelas, 14).map((c) => ({ n: nome(c[1]), v: c[2], eta: dataBr(c[4]), etb: dataBr(c[8]) || dataBr(c[6]), ets: dataBr(c[9]) || dataBr(c[7]), gate: dataBr(c[10]), s: c[0] })),
  },
  {
    id: 'BTP', nome: 'BTP', portos: ['SANTOS'], temGate: true,
    url: () => 'https://novo-tas.btp.com.br/ConsultasLivres/RecebimentoExportacao',
    extrair: ({ tabelas }) => linhasDe(tabelas, 12).map((c) => ({ n: nome(c[1]), v: c[2], eta: dataBr(c[4]), gate: dataBr(c[10]) })),
  },
  {
    id: 'SB', nome: 'Santos Brasil', portos: ['SANTOS'], temGate: false,
    url: () => 'https://www.santosbrasil.com.br/v2021/lista-de-atracacao',
    extrair: ({ tabelas }) => tabelas.flat().filter((c) => c.length === 10).map((c) => {
      const m = /^(.*?)\s+(\d{5}\s+\d{4})$/.exec(c[2]); // o navio vem junto com o número da escala
      return { n: nome(m ? m[1] : c[2]), v: m ? m[2] : '', eta: dataBr(c[4]), etb: dataBr(c[7]) || dataBr(c[6]), ets: dataBr(c[9]) || dataBr(c[8]) };
    }),
  },
  {
    id: 'PNV', nome: 'Portonave', portos: ['NAVEGANTES'], temGate: true, clicar: 'Esperados',
    url: () => 'https://extranet.portonave.com.br/line-up/',
    extrair: ({ tabelas }) => linhasDe(tabelas.slice(1, 2), 12).map((c) => ({ n: nome(c[1]), v: c[4], eta: dataBr(c[9]), etb: dataBr(c[10]), ets: dataBr(c[11]), gate: dataBr(c[6]) })),
  },
  {
    id: 'ITJ', nome: 'Porto de Itajaí', portos: ['ITAJAI'], temGate: false, clicar: 'Esperados',
    url: () => 'https://programacao.portoitajai.com.br/',
    extrair: ({ tabelas }) => tabelas.slice(2, 3).flat().filter((c) => c.length === 8 && /container/i.test(c[4]) && /JBS|ITAJA/i.test(c[0])).map((c) => ({ n: nome(c[1]), v: c[2], eta: dataBr(c[5]), etb: dataBr(c[6]) })),
  },
  maersk('ITAPOA', '0ODHB712UAZ82'),
  maersk('PARANAGUA', '3R8LV7CQTY45A'),
  maersk('SANTOS', '1BX66GARX9UAH'),
  maersk('ITAJAI', '0TKNIVVB82OVY'),
  maersk('RIO GRANDE', '1835DCIX1HYMX'),
  maersk('SALVADOR', '0CLBAS6FZOUBI'),
];

export const NOME_PORTO = { PARANAGUA: 'Paranaguá', SANTOS: 'Santos', NAVEGANTES: 'Navegantes', ITAPOA: 'Itapoá', ITAJAI: 'Itajaí', 'RIO GRANDE': 'Rio Grande', SALVADOR: 'Salvador' };
export const rotulo = (f) => (f.id.startsWith('M:') ? `${f.nome}, ${NOME_PORTO[f.portos[0]]}` : f.nome);

// Uma página que abre mas muda de layout costuma continuar dando linhas, só que sem as datas no lugar certo.
export function conferir(fonte, linhas) {
  const uteis = linhas.filter((r) => r.n && (r.eta || r.etb));
  if (!linhas.length) return { linhas: [], erro: 'A página abriu, mas nenhuma escala foi reconhecida. O site pode ter mudado de layout ou pedido uma verificação.' };
  if (uteis.length * 2 < linhas.length) return { linhas: [], erro: 'A página abriu, mas as datas não estão onde deveriam. O site pode ter mudado de layout.' };
  if (fonte.temGate && !uteis.some((r) => r.gate)) return { linhas: [], erro: 'A página abriu, mas nenhum gate foi encontrado. O site pode ter mudado de layout.' };
  return { linhas: uteis, erro: '' };
}

// Depois de duas falhas seguidas no mesmo site, sem nenhum acerto, as outras páginas dele não valem a espera.
export function valeTentar(fonte, feitas) {
  const host = (f) => new URL(f.url()).host, mesmas = FONTES.filter((f) => f.id in feitas && host(f) === host(fonte));
  return mesmas.length < 2 || mesmas.some((f) => feitas[f.id]);
}
