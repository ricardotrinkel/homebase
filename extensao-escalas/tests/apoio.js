// Dados fictícios para os testes: planilha .xlsb, páginas dos sites e um painel offline em miniatura.
import { deflateRawSync } from 'node:zlib';

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const utf16 = (s) => Buffer.concat([u32(s.length), Buffer.from(s, 'utf16le')]);
const reg = (tipo, dados = Buffer.alloc(0)) => {
  const t = tipo < 128 ? [tipo] : [(tipo & 0x7f) | 0x80, tipo >> 7], n = [];
  let r = dados.length;
  do { n.push((r & 0x7f) | (r > 127 ? 0x80 : 0)); r >>= 7; } while (r);
  return Buffer.concat([Buffer.from([...t, ...n]), dados]);
};

function zip(arquivos) {
  const partes = [], dir = [];
  let pos = 0;
  for (const [nome, dados] of arquivos) {
    const n = Buffer.from(nome), d = deflateRawSync(dados), c = Buffer.alloc(26);
    c.writeUInt16LE(20, 0); c.writeUInt16LE(8, 4); c.writeUInt32LE(d.length, 14); c.writeUInt32LE(dados.length, 18); c.writeUInt16LE(n.length, 22);
    partes.push(u32(0x04034b50), c, n, d);
    dir.push(Buffer.concat([u32(0x02014b50), Buffer.from([20, 0]), c, Buffer.alloc(10), u32(pos), n]));
    pos += 30 + n.length + d.length;
  }
  const fim = Buffer.alloc(18), tam = dir.reduce((s, x) => s + x.length, 0);
  fim.writeUInt16LE(dir.length, 4); fim.writeUInt16LE(dir.length, 6); fim.writeUInt32LE(tam, 8); fim.writeUInt32LE(pos, 12);
  return Buffer.concat([...partes, ...dir, u32(0x06054b50), fim]);
}

// linhas: listas de células (texto, número, booleano, null ou { erro }).
export function criarXlsb(linhas, aba = 'BASE DE DADOS') {
  const comuns = [], folha = [];
  linhas.forEach((l, i) => {
    folha.push(reg(0, Buffer.concat([u32(i), Buffer.alloc(13)])));
    l.forEach((v, c) => {
      if (v == null) return;
      const cab = Buffer.concat([u32(c), u32(0)]);
      if (typeof v === 'string') { if (!comuns.includes(v)) comuns.push(v); folha.push(reg(7, Buffer.concat([cab, u32(comuns.indexOf(v))]))); }
      else if (typeof v === 'object') folha.push(reg(3, Buffer.concat([cab, Buffer.from([v.erro])])));
      else if (typeof v === 'boolean') folha.push(reg(4, Buffer.concat([cab, Buffer.from([v ? 1 : 0])])));
      else if (Number.isInteger(v)) folha.push(reg(2, Buffer.concat([cab, u32(((v << 2) | 2) >>> 0)])));
      else { const d = Buffer.alloc(8); d.writeDoubleLE(v); folha.push(reg(5, Buffer.concat([cab, d]))); }
    });
  });
  const b = zip([
    ['xl/workbook.bin', reg(156, Buffer.concat([u32(0), u32(1), utf16('rId1'), utf16(aba)]))],
    ['xl/_rels/workbook.bin.rels', Buffer.from('<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.bin"/></Relationships>')],
    ['xl/sharedStrings.bin', Buffer.concat(comuns.map((s) => reg(19, Buffer.concat([Buffer.from([0]), utf16(s)]))))],
    ['xl/worksheets/sheet1.bin', Buffer.concat(folha)],
  ]);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

export const serial = (iso) => Date.parse(iso + (iso.length > 10 ? ':00Z' : 'T00:00:00Z')) / 864e5 + 25569;

const p2 = (n) => String(n).padStart(2, '0');
const em = (dias, hora) => { const d = new Date(Date.now() + dias * 864e5); return { d, hora }; };
export const br = (dias, hora = '12:00') => { const { d } = em(dias); return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${hora}`; };
export const en = (dias, hora = '12:00') => { const { d } = em(dias); return `${p2(d.getUTCDate())} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()} ${hora}`; };
export const iso = (dias, hora = '12:00') => { const { d } = em(dias); return d.toISOString().slice(0, 10) + (hora ? 'T' + hora : ''); };

export const linhaTcp = (navio, gate = br(5)) => ['PREVISTO', navio, '001N', '', br(8), '', br(8, '18:00'), br(9), '', '', gate, '', '', ''];
export const linhaBtp = (navio) => ['1', navio, '002N', '', br(10), '', '', '', '', '', br(7), ''];
export const blocoMaersk = (navio, gate = en(6)) => ['Vessel/Voyage', navio, 'Service X | 003N', 'Arrival', en(9), 'Departure', en(10), 'Shipping Instructions', en(4), 'Container gate-in', gate].join('\n');
const tabela = (linhas) => `<table>${linhas.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;

// Páginas fictícias por endereço. O BTP fica "fora do ar" de propósito e Salvador pede verificação.
export function paginaFicticia(url) {
  const u = new URL(url), pagina = (corpo) => `<!doctype html><meta charset="utf-8"><body>${corpo}</body>`;
  const depois = (html) => pagina(`<div id="x"></div><script>setTimeout(()=>{document.getElementById('x').innerHTML=${JSON.stringify(html)}},900)</script>`);
  const guia = (vazias, html) => pagina(`<ul><li onclick="document.getElementById('x').innerHTML=${JSON.stringify(html).replace(/"/g, '&quot;')}"><span>Esperados</span></li></ul>${'<table></table>'.repeat(vazias)}<div id="x"></div>`);
  if (u.host === 'portal.tcp.com.br') return depois(tabela([linhaTcp('NAVIO TESTE ALFA'), linhaTcp('NAVIO TESTE BRAVO')]));
  if (u.host === 'novo-tas.btp.com.br') return null;
  if (u.host === 'www.santosbrasil.com.br') return depois(tabela([['', '', 'NAVIO TESTE CHARLIE 12345 2026', '', br(10), '', br(11), '', br(12), '']]));
  if (u.host === 'extranet.portonave.com.br') return guia(1, tabela([['', 'NAVIO TESTE DELTA', '', '', '004N', '', br(3), '', '', br(6), br(6, '20:00'), br(7)]]));
  if (u.host === 'programacao.portoitajai.com.br') return guia(2, tabela([['JBS', 'NAVIO TESTE ECO', '005N', '', 'Container', br(5), br(5, '20:00'), '']]));
  if (u.host === 'www.maersk.com') {
    if (u.searchParams.get('portGeoId') === '0CLBAS6FZOUBI') return pagina('<main>Access Denied</main>');
    return pagina(`<main style="white-space:pre-line">${blocoMaersk('NAVIO TESTE ALFA')}\n${blocoMaersk('NAVIO TESTE FOX')}</main>`);
  }
  return null;
}

// Mesma estrutura do HTML offline: dados em window.__OFF, motor de cálculo e a barra de filtros.
export function painelFicticio(horasBase = 1) {
  const baseEm = new Date(Date.now() - horasBase * 36e5).toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(' ', 'T').slice(0, 16);
  const colunas = ['carga', 'unidade', 'regional', 'navio', 'porto', 'destino', 'armador', 'gate', 'draft', 'plan', 'ets', 'nf', 'gin', 't', 'base_em'];
  const linhas = [
    ['900001', 'UNIDADE A', 'SUL', 'NAVIO TESTE ALFA', 'PARANAGUA', 'DESTINO X', 'ARMADOR 1', iso(6), iso(4), iso(1, ''), iso(9, ''), null, null, 25, baseEm],
    ['900002', null, 'SUL', 'NAVIO TESTE ALFA', 'PARANAGUA', 'DESTINO X', 'ARMADOR 1', iso(6), iso(4), iso(8, ''), iso(9, ''), null, null, 25, baseEm],
  ];
  const dados = { filtros: {}, extras: { escalas: [{ porto: 'PARANAGUA', linhas: 'ANTIGO <b>', fontes: 'TCP', consultado_em: '2020-01-01T00:00' }, { porto: 'SALVADOR', linhas: 'MANTIDO', fontes: 'Maersk', consultado_em: '2020-01-01T00:00' }] }, dados: { colunas, linhas } };
  const motor = `function motorOffline(){const E=window.__OFF;const pintar=()=>{document.getElementById('saida').textContent=E.extras.escalas.map(p=>p.porto+'='+p.linhas).join('\\n')};window.dash={setParams:()=>setTimeout(pintar,0),data:()=>({status:'ok',data:E.dados.linhas.map(l=>Object.fromEntries(E.dados.colunas.map((c,i)=>[c,l[i]])))})};pintar();}`;
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Painel de teste</title><body><p data-offline>Versão offline gerada em <span data-gerado>hoje</span>. Os dados não se atualizam.</p><div id="filtros"></div><pre id="saida"></pre><script>window.__OFF=${JSON.stringify(dados).replace(/</g, '\\u003c')};(${motor})();</script></body></html>`;
}
