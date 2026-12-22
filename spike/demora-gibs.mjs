// Mide la demora de GIBS: ahora menos la última hora publicada de cada capa GOES-East.
// Usa DescribeDomains, que está al día. GetCapabilities llega con más atraso.
// Uso: node demora-gibs.mjs
import { GIBS, CAPAS_GIBS } from './fuentes.js';

const ahora = new Date();
const inicio = new Date(ahora.getTime() - 4 * 3600e3);
const iso = (d) => d.toISOString().slice(0, 19) + 'Z';
console.log('ahora', iso(ahora));

for (const { id, tms } of Object.values(CAPAS_GIBS)) {
  const url = `${GIBS}/1.0.0/${id}/default/${tms}/all/${iso(inicio)}--${iso(ahora)}.xml`;
  const xml = await (await fetch(url)).text();
  const dominio = /<Domain>([^<]*)<\/Domain>/.exec(xml)?.[1] ?? '';
  const partes = dominio.split(',').at(-1).split('/');
  const ultima = partes.length > 1 ? partes[1] : partes[0];
  const demora = Math.round((ahora - Date.parse(ultima)) / 60000);
  console.log(`${id}: última ${ultima}, demora ${demora} min | ${dominio}`);
}
