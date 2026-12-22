// Leitor mínimo de planilhas .xlsb (Excel binário): abre o ZIP, lê a lista de abas e devolve as células.
// Lê só valores. Fórmulas saem com o último resultado que o Excel salvou.

const texto = new TextDecoder('utf-16le');

async function abrirZip(buffer) {
  const v = new DataView(buffer), utf8 = new TextDecoder();
  let fim = buffer.byteLength - 22;
  const limite = Math.max(0, fim - 65535);
  while (fim >= limite && v.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < limite) throw new Error('O arquivo não é uma planilha do Excel válida.');
  const arquivos = new Map();
  let p = v.getUint32(fim + 16, true);
  for (let i = v.getUint16(fim + 10, true); i > 0; i--) {
    const nome = utf8.decode(new Uint8Array(buffer, p + 46, v.getUint16(p + 28, true)));
    arquivos.set(nome.toLowerCase(), { metodo: v.getUint16(p + 10, true), tamanho: v.getUint32(p + 20, true), inicio: v.getUint32(p + 42, true) });
    p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (nome) => {
    const a = arquivos.get(nome.toLowerCase());
    if (!a) return null;
    const dados = a.inicio + 30 + v.getUint16(a.inicio + 26, true) + v.getUint16(a.inicio + 28, true);
    const bytes = new Uint8Array(buffer, dados, a.tamanho);
    if (a.metodo === 0) return bytes;
    const fluxo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(fluxo).arrayBuffer());
  };
}

// Cada registro do formato binário tem tipo (1 a 2 bytes) e tamanho (1 a 4 bytes), em blocos de 7 bits.
function* registros(bytes) {
  let p = 0;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (p < bytes.length) {
    let tipo = bytes[p++];
    if (tipo & 0x80) tipo = (tipo & 0x7f) | ((bytes[p++] & 0x7f) << 7);
    let tamanho = 0;
    for (let i = 0; i < 4; i++) { const b = bytes[p++]; tamanho |= (b & 0x7f) << (7 * i); if (!(b & 0x80)) break; }
    yield { tipo, p, v };
    p += tamanho;
  }
}

const lerTexto = (v, p) => {
  const n = v.getUint32(p, true);
  return n === 0xffffffff ? '' : texto.decode(new Uint8Array(v.buffer, v.byteOffset + p + 4, n * 2));
};
const lerRk = (v, p) => {
  const n = v.getInt32(p, true);
  let x;
  if (n & 2) x = n >> 2;
  else { const d = new DataView(new ArrayBuffer(8)); d.setInt32(4, n & ~3, true); x = d.getFloat64(0, true); }
  return n & 1 ? x / 100 : x;
};

export async function abrirXlsb(buffer) {
  const ler = await abrirZip(buffer);
  const livro = await ler('xl/workbook.bin');
  if (!livro) throw new Error('A planilha não está no formato .xlsb. Salve como "Pasta de Trabalho Binária do Excel".');
  const rels = new TextDecoder().decode(await ler('xl/_rels/workbook.bin.rels'));
  const alvo = {};
  for (const [tag] of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]*)"/.exec(tag)?.[1], caminho = /\bTarget="([^"]*)"/.exec(tag)?.[1];
    if (id && caminho) alvo[id] = caminho.startsWith('/') ? caminho.slice(1) : 'xl/' + caminho;
  }
  const abas = [];
  for (const { tipo, p, v } of registros(livro)) {
    if (tipo !== 156) continue; // aba: visibilidade, id, relação, nome
    const rel = lerTexto(v, p + 8);
    abas.push({ nome: lerTexto(v, p + 8 + 4 + rel.length * 2), arquivo: alvo[rel] });
  }
  let comuns;
  const textosComuns = async () => {
    if (comuns) return comuns;
    comuns = [];
    const b = await ler('xl/sharedStrings.bin');
    if (b) for (const { tipo, p, v } of registros(b)) if (tipo === 19) comuns.push(lerTexto(v, p + 1));
    return comuns;
  };
  return {
    abas: abas.map((a) => a.nome),
    // Devolve uma lista de linhas; cada linha é uma lista esparsa, na ordem das colunas.
    async linhas(nome) {
      const aba = abas.find((a) => a.nome === nome), bytes = aba?.arquivo && await ler(aba.arquivo);
      if (!bytes) throw new Error(`Não achei a aba ${nome} na planilha.`);
      const st = await textosComuns(), linhas = [];
      let atual;
      for (const { tipo, p, v } of registros(bytes)) {
        if (tipo === 0) { atual = []; linhas[v.getUint32(p, true)] = atual; continue; }
        if (tipo < 2 || tipo > 11 || !atual) continue;
        const col = v.getUint32(p, true), q = p + 8;
        if (tipo === 2) atual[col] = lerRk(v, q);
        else if (tipo === 5 || tipo === 9) atual[col] = v.getFloat64(q, true);
        else if (tipo === 6 || tipo === 8) atual[col] = lerTexto(v, q);
        else if (tipo === 7) atual[col] = st[v.getUint32(q, true)];
        else if (tipo === 4 || tipo === 10) atual[col] = v.getUint8(q) !== 0;
        else atual[col] = { erro: v.getUint8(q) }; // #N/D, #REF! etc.
      }
      return linhas;
    },
  };
}
