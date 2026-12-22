// Datas no formato AAAA-MM-DDTHH:MM, sempre no horário de Brasília, como os sites publicam.
const MESES = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

// "28/12/2026 18:30" (terminais)
export const dataBr = (s) => {
  const m = /(\d\d)\/(\d\d)\/(\d{4})\s*(\d\d:\d\d)?/.exec(s || '');
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4] || '00:00'}` : '';
};
// "28 Dec 2026 18:30" (Maersk)
export const dataEn = (s) => {
  const m = /(\d\d) (\w{3}) (\d{4}) (\d\d:\d\d)/.exec(s || '');
  return m && MESES[m[2]] ? `${m[3]}-${MESES[m[2]]}-${m[1]}T${m[4]}` : '';
};
export const agoraSP = (d = new Date()) => d.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(' ', 'T').slice(0, 16);
// Horas corridas, só para comparar datas entre si. Data sem hora vale meio-dia.
export const horas = (s) => Date.parse((s.length > 10 ? s : s + 'T12:00') + 'Z') / 36e5;
export const mostrar = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}${s.length > 10 ? ' ' + s.slice(11, 16) : ''}` : '—');
