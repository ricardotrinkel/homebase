import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargasDaPlanilha, verificarBase } from '../verificador/base.js';
import { cargasDoPainel, painelComEscalas } from '../verificador/painel.js';
import { criarXlsb, painelFicticio, serial } from './apoio.js';

const AGORA = '2026-06-10T14:00';
const carga = (o) => ({ carga: '1', unidade: 'U', regional: 'R', navio: 'NAVIO', porto: 'SANTOS', destino: 'D', armador: 'A', gate: '2026-06-20T12:00', draft: '2026-06-18T12:00', plan: '2026-06-15', ets: '2026-06-22', nf: null, gin: null, t: 25, base_em: '2026-06-10T08:00', ...o });
const titulos = (lista, agora = AGORA) => verificarBase(lista, { agora }).achados.map((a) => a.titulo);
const acha = (o, re) => assert.ok(titulos([carga(o)]).some((t) => re.test(t)), `esperava ${re}: ${titulos([carga(o)])}`);

test('base correta não gera alerta', () => assert.deepEqual(titulos([carga()]), []));
test('base desatualizada só depois de 24 horas', () => {
  assert.deepEqual(titulos([carga({ base_em: '2026-06-09T14:00' })]), []);
  acha({ base_em: '2026-06-09T12:00' }, /desatualizada.*26 horas/);
  acha({ base_em: '2026-06-05T12:00' }, /desatualizada.*5 dias/);
  acha({ base_em: null }, /não informa/);
  acha({ base_em: '2026-06-12T12:00' }, /futuro/);
  assert.deepEqual(titulos([]), ['A base está vazia']);
});
test('campos vazios, com traço ou com erro do Excel', () => {
  acha({ unidade: '-' }, /Unidade em branco/);
  acha({ regional: 'SEM REGIONAL' }, /Regional em branco/);
  acha({ gate: null }, /gate em branco, com navio/);
  acha({ t: 0 }, /Volume/);
});
test('carga sem navio não acusa falta de gate, só avisa que falta nomear', () => {
  assert.deepEqual(titulos([carga({ navio: '-', gate: null, draft: null, ets: null, porto: null, armador: null })]), ['Ainda sem navio nomeado']);
});
test('datas incoerentes', () => {
  acha({ gate: '2026-06-23T08:00' }, /Gate depois da saída/);
  acha({ draft: '2026-06-21T08:00' }, /Draft vence depois do gate/);
  acha({ plan: '2026-06-21' }, /depois do gate/);
  acha({ nf: '2026-06-09', gin: '2026-06-08' }, /Gate-in antes/);
  acha({ nf: '2026-06-11' }, /Nota fiscal com data futura/);
  acha({ gin: '2026-06-11' }, /Gate-in com data futura/);
  acha({ ets: '2026-06-09', gate: '2026-06-07T12:00', draft: '2026-06-06T12:00', plan: '2026-06-05' }, /já saiu/);
  acha({ ets: '2062-06-22' }, /inválida/);
  acha({ gate: 'a definir' }, /inválida/);
  assert.deepEqual(titulos([carga({ gate: '2026-06-22T18:00', plan: '2026-06-22' })]), []); // mesmo dia do ETS não é erro
});
test('gate fora do padrão do navio aponta só a minoria', () => {
  const v = verificarBase([carga({ carga: '1' }), carga({ carga: '2' }), carga({ carga: '3', gate: '2026-06-20T18:00' }), carga({ carga: '4', gate: '2026-07-20T12:00', ets: '2026-07-22' })], { agora: AGORA });
  assert.deepEqual(v.achados.map((a) => a.exemplos), [['3']]);
});

const CAB = ['MODALIDADE', 'Carga', 'DS_LOCAL_OVACAO', 'REGIONAL AJUSTADO', 'NM_NAVIO', 'NM_PORTO_ORIGEM', 'NM_PORTO_DESTINO', 'NM_ARMADOR', 'Data_DeadLine_Gate', 'Dt DeadLine Draft', 'Data Planner Alterada', 'DT_ETS', 'DT_EMISSAO_NOTA_FISCAL_REF', 'DT_GATE_IN', 'Volume OC', 'DT_ATUALIZACAO'];
const linha = (id, o = {}) => { const l = ['MARITIMO', id, 'UNIDADE Ç', 'SUL', 'NAVIO', 'SANTOS', 'D', 'A', serial('2026-06-20T12:00'), serial('2026-06-18T18:00'), serial('2026-06-15'), serial('2026-06-22'), '-', '-', 12500.5, serial('2026-06-10T08:35')]; for (const k in o) l[CAB.indexOf(k)] = o[k]; return l; };

test('planilha .xlsb: soma os itens da carga, ignora outros modais e converte datas', async () => {
  const c = await cargasDaPlanilha(criarXlsb([[], ['Título'], CAB, linha(900001), linha(900001), linha(900002, { MODALIDADE: 'RODOVIARIO' }), linha(900003, { NM_NAVIO: { erro: 42 } })]));
  assert.equal(c.length, 2);
  assert.deepEqual([c[0].carga, c[0].unidade, c[0].gate, c[0].draft, c[0].ets, c[0].nf, c[0].t, c[0].base_em], ['900001', 'UNIDADE Ç', '2026-06-20T12:00', '2026-06-18T18:00', '2026-06-22', null, 25.001, '2026-06-10T08:35']);
  assert.equal(c[1].navio, null);
});
test('planilha: itens da mesma carga com gates diferentes', async () => {
  const c = await cargasDaPlanilha(criarXlsb([CAB, linha(1), linha(1, { Data_DeadLine_Gate: serial('2026-06-21T12:00') })]));
  assert.ok(titulos(c).some((t) => /Itens da mesma carga/.test(t)));
});
test('planilha errada recebe uma explicação', async () => {
  await assert.rejects(cargasDaPlanilha(new TextEncoder().encode('isto não é uma planilha, é um texto qualquer').buffer), /não é uma planilha/);
  await assert.rejects(cargasDaPlanilha(criarXlsb([CAB], 'OUTRA')), /aba BASE DE DADOS/);
  await assert.rejects(cargasDaPlanilha(criarXlsb([CAB.filter((c) => c !== 'DT_ETS'), []])), /DT_ETS/);
});
test('painel offline: lê as cargas e troca só as escalas dos portos lidos', () => {
  const html = painelFicticio(), novo = painelComEscalas(html, [{ porto: 'PARANAGUA', linhas: 'NOVO </script>', fontes: 'TCP', consultado_em: '2026-06-10T14:00' }]);
  assert.equal(cargasDoPainel(html).length, 2);
  assert.deepEqual(cargasDoPainel(novo), cargasDoPainel(html));
  assert.equal(novo.split('</script>').length, html.split('</script>').length); // o texto lido não fecha o script
  assert.match(novo, /MANTIDO/);
  assert.doesNotMatch(novo, /ANTIGO/);
  assert.throws(() => cargasDoPainel('<html></html>'), /não é o HTML offline/);
});
