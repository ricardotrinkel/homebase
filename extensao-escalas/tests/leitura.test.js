import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FONTES, conferir, lerMaersk, valeTentar } from '../leitura/fontes.js';
import { juntarPortos, mesclarPortos, ORDEM } from '../leitura/portos.js';
import { dataBr, dataEn } from '../leitura/datas.js';
import { testarSite } from '../verificador/conexao.js';
import { blocoMaersk, linhaBtp, linhaTcp } from './apoio.js';
import { readFileSync } from 'node:fs';

const fonte = (id) => FONTES.find((f) => f.id === id);
const AGORA = '2026-06-10T08:00';

test('datas dos terminais e da Maersk', () => {
  assert.equal(dataBr('28/06/2026 18:30'), '2026-06-28T18:30');
  assert.equal(dataBr('28/06/2026'), '2026-06-28T00:00');
  assert.equal(dataBr('a confirmar'), '');
  assert.equal(dataEn('05 Jul 2026 07:00'), '2026-07-05T07:00');
  assert.equal(dataEn('05 Xyz 2026 07:00'), '');
});
test('TCP: usa a previsão enquanto não há atracação e ignora linhas de cabeçalho', () => {
  const l = linhaTcp('navio  teste alfa', '15/06/2026 12:00');
  l[4] = '18/06/2026 06:00'; l[6] = '18/06/2026 10:00'; l[7] = '19/06/2026 10:00';
  const r = fonte('TCP').extrair({ tabelas: [[[], ['x', 'y'], l]] });
  assert.deepEqual(r, [{ n: 'NAVIO TESTE ALFA', v: '001N', eta: '2026-06-18T06:00', etb: '2026-06-18T10:00', ets: '2026-06-19T10:00', gate: '2026-06-15T12:00', s: 'PREVISTO' }]);
});
test('Santos Brasil: separa o navio do número da escala', () => {
  const r = fonte('SB').extrair({ tabelas: [[['', '', 'NAVIO TESTE 7 12345 2026', '', '18/06/2026 06:00', '', '', '', '', '']]] });
  assert.deepEqual([r[0].n, r[0].v], ['NAVIO TESTE 7', '12345 2026']);
});
test('Portonave e Itajaí: leem só a tabela de navios esperados', () => {
  const l = ['', 'NAVIO DELTA', '', '', '004N', '', '14/06/2026 12:00', '', '', '16/06/2026 12:00', '', ''];
  assert.equal(fonte('PNV').extrair({ tabelas: [[l, l], [l]] }).length, 1);
  assert.equal(fonte('PNV').extrair({ tabelas: [] }).length, 0);
  const i = (t) => ['JBS', 'NAVIO ECO', '1', '', t, '16/06/2026 12:00', '', ''];
  assert.equal(fonte('ITJ').extrair({ tabelas: [[], [], [i('Container'), i('Carga geral')]] }).length, 1);
});
test('Maersk: lê os blocos de texto e aceita prazo ausente', () => {
  const [a, b] = lerMaersk({ texto: 'Cabeçalho\n' + blocoMaersk('NAVIO UM', '12 Jun 2026 08:00') + '\nVessel/Voyage\nNAVIO DOIS\nS | 9W\nArrival\n20 Jun 2026 01:00' });
  assert.deepEqual([a.n, a.v, a.gate], ['NAVIO UM', '003N', '2026-06-12T08:00']);
  assert.deepEqual([b.n, b.eta, b.gate], ['NAVIO DOIS', '2026-06-20T01:00', '']);
});
test('mudança de layout vira falha, e não dado errado', () => {
  const boa = { n: 'A', eta: '2026-06-18T06:00', gate: '2026-06-15T12:00' };
  assert.match(conferir(fonte('TCP'), []).erro, /nenhuma escala/);
  assert.match(conferir(fonte('TCP'), [{ n: 'A', eta: '', etb: '' }, { n: 'B', eta: '' }, boa]).erro, /datas/);
  assert.match(conferir(fonte('TCP'), [{ ...boa, gate: '' }]).erro, /gate/);
  assert.equal(conferir(fonte('SB'), [{ ...boa, gate: '' }]).erro, ''); // este site não publica gate
  assert.equal(conferir(fonte('TCP'), [boa]).linhas.length, 1);
});
test('junta terminal e armador: vale o gate do terminal e o outro fica anotado', () => {
  const [p] = juntarPortos({
    TCP: [{ n: 'NAVIO', v: '1', eta: '2026-06-18T06:00', etb: '', ets: '2026-06-19T06:00', gate: '2026-06-15T12:00' }],
    'M:PARANAGUA': [{ n: 'NAVIO', v: '1', eta: '2026-06-18T09:00', ets: '', gate: '2026-06-15T18:00', draft: '2026-06-13T12:00' }],
  }, AGORA);
  assert.equal(p.linhas, 'NAVIO|1|2606180600||2606190600|2606151200|2606151800|2606131200||TM');
  assert.equal(p.fontes, 'TCP e Maersk');
  assert.equal(p.consultado_em, AGORA);
});
test('escalas distantes do mesmo navio e escala omitida não se misturam', () => {
  const [p] = juntarPortos({ TCP: [
    { n: 'NAVIO', eta: '2026-06-18T06:00' }, { n: 'NAVIO', eta: '2026-06-30T06:00' }, { n: 'NAVIO', eta: '2026-06-18T07:00', s: 'OMITIDO' },
    { n: 'JA SAIU', eta: '2026-06-01T06:00' }, { n: 'LONGE', eta: '2026-09-01T06:00' },
  ] }, AGORA);
  const l = p.linhas.split('\n');
  assert.equal(l.length, 3);
  assert.equal(l.filter((x) => x.split('|')[8] === 'X').length, 1);
});
test('nome com barra vertical não quebra as colunas do painel', () => {
  const [p] = juntarPortos({ BTP: fonte('BTP').extrair({ tabelas: [[linhaBtp('NAVIO | X')]] }) }, new Date().toISOString().slice(0, 16));
  assert.equal(p.linhas.split('|').length, 10);
});
test('porto sem nenhuma fonte mantém o dado anterior', () => {
  const novos = juntarPortos({ PNV: [] }, AGORA);
  assert.deepEqual(novos.map((p) => p.porto), ['NAVEGANTES']);
  assert.deepEqual(mesclarPortos([{ porto: 'SANTOS', v: 1 }, { porto: 'NAVEGANTES', v: 1 }], novos).map((p) => [p.porto, p.v]), [['SANTOS', 1], ['NAVEGANTES', undefined]]);
});
test('toda fonte tem porto, e a permissão cobre só os sites lidos', () => {
  assert.deepEqual(Object.values(ORDEM).flat().sort(), FONTES.map((f) => f.id).sort());
  const m = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(m.host_permissions.sort(), [...new Set(FONTES.map((f) => new URL(f.url()).origin + '/*'))].sort());
});
test('teste de conexão separa site fora do ar, recusa e resposta', async () => {
  const com = (r) => testarSite('https://exemplo.test', async () => { if (r instanceof Error) throw r; return r; });
  assert.equal((await com({ ok: true, status: 200 })).ok, true);
  assert.match((await com({ ok: false, status: 403 })).texto, /Recusou/);
  assert.match((await com({ ok: false, status: 500 })).texto, /erro 500/);
  assert.match((await com(new TypeError('Failed to fetch'))).texto, /Sem conexão/);
  assert.match((await com(Object.assign(new Error(), { name: 'TimeoutError' }))).texto, /20 segundos/);
});
test('desiste de um site só depois de duas falhas sem nenhum acerto', () => {
  const salvador = fonte('M:SALVADOR');
  assert.equal(valeTentar(salvador, { TCP: false, BTP: false, 'M:ITAPOA': false }), true);
  assert.equal(valeTentar(salvador, { 'M:ITAPOA': false, 'M:PARANAGUA': false }), false);
  assert.equal(valeTentar(salvador, { 'M:ITAPOA': true, 'M:PARANAGUA': false, 'M:SANTOS': false }), true);
});
