// Confere a base de cargas: idade, campos vazios e datas que não fazem sentido entre si.
import { horas } from '../leitura/datas.js';
import { abrirXlsb } from './xlsb.js';

const LIMITE_HORAS = 24, EXEMPLOS = 8;

// Campo do painel → coluna da aba BASE DE DADOS. Datas marcadas com d (dia) ou h (dia e hora).
const COLUNAS = {
  carga: ['Carga'], unidade: ['DS_LOCAL_OVACAO'], regional: ['REGIONAL AJUSTADO'], navio: ['NM_NAVIO'], porto: ['NM_PORTO_ORIGEM'], destino: ['NM_PORTO_DESTINO'], armador: ['NM_ARMADOR'],
  gate: ['Data_DeadLine_Gate', 'h'], draft: ['Dt DeadLine Draft', 'h'], plan: ['Data Planner Alterada', 'd'], ets: ['DT_ETS', 'd'], nf: ['DT_EMISSAO_NOTA_FISCAL_REF', 'd'], gin: ['DT_GATE_IN', 'd'],
};
const NOMES = { carga: 'Carga', unidade: 'Unidade', regional: 'Regional', navio: 'Navio', porto: 'Porto de origem', destino: 'Destino', armador: 'Armador', gate: 'Deadline do gate', draft: 'Deadline do draft', plan: 'Data do planner', ets: 'ETS', t: 'Volume' };

// O Excel traz "-" e erros como #N/D no lugar do vazio; o painel troca regional vazia por SEM REGIONAL.
const vazio = (v) => v == null || v === '' || v === '-' || v === 'SEM REGIONAL' || typeof v === 'object';
const dataExcel = (v, tipo) => {
  if (vazio(v)) return null;
  if (typeof v !== 'number') return String(v); // texto onde deveria haver data: fica para o verificador apontar
  return new Date(Math.round((v - 25569) * 86400) * 1000).toISOString().slice(0, tipo === 'd' ? 10 : 16);
};

// Lê a planilha .xlsb e devolve uma linha por carga marítima, com os mesmos campos do painel.
export async function cargasDaPlanilha(buffer) {
  const livro = await abrirXlsb(buffer), aba = livro.abas.find((a) => a.trim().toUpperCase() === 'BASE DE DADOS');
  if (!aba) throw new Error('A planilha não tem a aba BASE DE DADOS.');
  const linhas = await livro.linhas(aba);
  const topo = linhas.findIndex((l) => l?.includes('Carga') && l.includes('NM_NAVIO'));
  if (topo < 0) throw new Error('Não achei o cabeçalho da aba BASE DE DADOS (colunas Carga e NM_NAVIO).');
  const col = (nome) => linhas[topo].findIndex((c) => typeof c === 'string' && c.trim() === nome);
  const mod = col('MODALIDADE'), vol = col('Volume OC'), atual = col('DT_ATUALIZACAO');
  const onde = Object.entries(COLUNAS).map(([campo, [nome, tipo]]) => ({ campo, tipo, i: col(nome), nome }));
  const faltam = [...onde.filter((c) => c.i < 0).map((c) => c.nome), ...[['MODALIDADE', mod], ['Volume OC', vol], ['DT_ATUALIZACAO', atual]].filter(([, i]) => i < 0).map(([n]) => n)];
  if (faltam.length) throw new Error('A aba BASE DE DADOS está sem as colunas: ' + faltam.join(', ') + '.');
  const cargas = new Map();
  let baseEm = '';
  for (const l of linhas.slice(topo + 1)) {
    if (!l) continue;
    const em = dataExcel(l[atual], 'h');
    if (em && em > baseEm) baseEm = em;
    if (l[mod] !== 'MARITIMO') continue;
    const r = Object.fromEntries(onde.map(({ campo, tipo, i }) => [campo, tipo ? dataExcel(l[i], tipo) : vazio(l[i]) ? null : String(l[i]).trim()]));
    const t = typeof l[vol] === 'number' ? l[vol] / 1000 : 0, c = cargas.get(r.carga);
    if (!c) { cargas.set(r.carga, { ...r, t }); continue; }
    c.t += t; // a carga ocupa uma linha por item
    if ((c.navio && r.navio && c.navio !== r.navio) || (c.gate && r.gate && c.gate !== r.gate)) c.divergente = true;
    for (const k in r) c[k] ??= r[k];
  }
  return [...cargas.values()].map((c) => ({ ...c, base_em: baseEm }));
}

const DATA = /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/;
const dataBoa = (s) => DATA.test(s) && !Number.isNaN(horas(s));

export function verificarBase(cargas, { agora, origem = '' }) {
  if (!Array.isArray(cargas) || !cargas.length) return { origem, em: agora, total: 0, baseEm: '', idade: null, achados: [{ tipo: 'base', nivel: 'erro', titulo: 'A base está vazia', n: 0, exemplos: [] }] };
  const baseEm = cargas.find((r) => !vazio(r.base_em))?.base_em || '', achados = [];
  const junta = (tipo, nivel, titulo, lista) => { if (lista.length) achados.push({ tipo, nivel, titulo, n: lista.length, exemplos: lista.slice(0, EXEMPLOS).map((r) => (vazio(r.carga) ? 'sem número' : String(r.carga))) }); };
  const idade = dataBoa(baseEm) ? Math.round(horas(agora) - horas(baseEm)) : null;
  if (idade === null) achados.push({ tipo: 'base', nivel: 'erro', titulo: 'A base não informa quando foi atualizada', n: 0, exemplos: [] });
  else if (idade < -1) achados.push({ tipo: 'base', nivel: 'erro', titulo: 'A data de atualização da base está no futuro. Confira o relógio do computador', n: 0, exemplos: [] });
  else if (idade > LIMITE_HORAS) achados.push({ tipo: 'base', nivel: 'erro', titulo: `Base desatualizada: a última atualização foi há ${idade < 72 ? idade + ' horas' : Math.floor(idade / 24) + ' dias'}`, n: 0, exemplos: [] });

  // Campos vazios. Gate, porto e armador só fazem falta depois que a carga tem navio.
  const comNavio = cargas.filter((r) => !vazio(r.navio));
  for (const k of ['carga', 'unidade', 'regional', 'destino', 'plan']) junta('vazio', 'erro', `${NOMES[k]} em branco`, cargas.filter((r) => vazio(r[k])));
  junta('vazio', 'erro', 'Volume em branco ou zerado', cargas.filter((r) => !(Number(r.t) > 0)));
  for (const k of ['porto', 'armador', 'gate', 'draft', 'ets']) junta('vazio', 'erro', `${NOMES[k]} em branco, com navio nomeado`, comNavio.filter((r) => vazio(r[k])));
  junta('vazio', 'aviso', 'Ainda sem navio nomeado', cargas.filter((r) => vazio(r.navio)));

  // Datas. Compara dias quando um dos lados não tem hora.
  const dia = (s) => s.slice(0, 10), hoje = dia(dataBoa(baseEm) ? baseEm : agora);
  const datas = ['gate', 'draft', 'plan', 'ets', 'nf', 'gin'];
  const ruim = (r) => datas.some((k) => !vazio(r[k]) && (!dataBoa(r[k]) || Math.abs(horas(r[k]) - horas(hoje)) > 24 * 400));
  junta('data', 'erro', 'Data inválida ou a mais de um ano da base', cargas.filter(ruim));
  const boas = cargas.filter((r) => !ruim(r)), tem = (...ks) => boas.filter((r) => ks.every((k) => !vazio(r[k])));
  junta('data', 'erro', 'Gate depois da saída do navio (ETS)', tem('gate', 'ets').filter((r) => dia(r.gate) > r.ets));
  junta('data', 'erro', 'Draft depois da saída do navio (ETS)', tem('draft', 'ets').filter((r) => dia(r.draft) > r.ets));
  junta('data', 'erro', 'Gate-in com data futura', tem('gin').filter((r) => dia(r.gin) > hoje));
  junta('data', 'erro', 'Nota fiscal com data futura', tem('nf').filter((r) => dia(r.nf) > hoje));
  junta('data', 'erro', 'Gate-in antes da nota fiscal', tem('gin', 'nf').filter((r) => r.gin < r.nf));
  junta('data', 'erro', 'Navio já saiu (ETS vencido) e a carga não tem gate-in', tem('ets').filter((r) => vazio(r.gin) && r.ets < hoje));
  junta('data', 'erro', 'Carregamento planejado para depois do gate', tem('plan', 'gate').filter((r) => vazio(r.nf) && vazio(r.gin) && r.plan > dia(r.gate)));
  junta('data', 'aviso', 'Draft vence depois do gate', tem('draft', 'gate').filter((r) => r.draft > r.gate));

  // O mesmo navio no mesmo porto, na mesma escala, deveria ter um gate só.
  const escalas = {};
  for (const r of tem('navio', 'porto', 'gate')) (escalas[r.navio + '|' + r.porto] ||= []).push(r);
  const gates = Object.values(escalas).flatMap((l) => {
    const uso = {};
    l.forEach((r) => { uso[r.gate] = (uso[r.gate] || 0) + 1; });
    return l.filter((r) => Object.keys(uso).some((g) => g !== r.gate && Math.abs(horas(g) - horas(r.gate)) <= 120 && (uso[g] > uso[r.gate] || (uso[g] === uso[r.gate] && g < r.gate))));
  });
  junta('data', 'aviso', 'Gate diferente do usado pela maioria das cargas do mesmo navio e porto', gates);
  junta('data', 'erro', 'Itens da mesma carga com navio ou gate diferentes', cargas.filter((r) => r.divergente));
  return { origem, em: agora, total: cargas.length, baseEm, idade, achados };
}
