// Lê e regrava o HTML offline do painel, que guarda os dados em window.__OFF.
import { mesclarPortos } from '../leitura/portos.js';

const INICIO = 'window.__OFF=', FIM = ';(function motorOffline(';

function abrir(html) {
  const a = html.indexOf(INICIO), b = html.indexOf(FIM, a);
  if (a < 0 || b < 0) throw new Error('Este arquivo não é o HTML offline do painel de riscos.');
  return { antes: html.slice(0, a + INICIO.length), dados: JSON.parse(html.slice(a + INICIO.length, b)), depois: html.slice(b) };
}

export function cargasDoPainel(html) {
  const { colunas, linhas } = abrir(html).dados.dados;
  return linhas.map((l) => Object.fromEntries(colunas.map((c, i) => [c, l[i]])));
}

export function painelComEscalas(html, portos) {
  const { antes, dados, depois } = abrir(html);
  dados.extras = { ...dados.extras, escalas: mesclarPortos(dados.extras?.escalas, portos) };
  return antes + JSON.stringify(dados).replace(/</g, '\\u003c') + depois;
}
