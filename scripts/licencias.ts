// Arma el aviso de licencias de las librerías que van dentro del sitio compilado.
// Varias (MIT, BSD, ISC) piden incluir su aviso de copyright al distribuirlas, y la
// compilación borra esos comentarios del código: este archivo los reemplaza.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { ARCHIVO_LICENCIAS } from '../src/config.ts';

interface PaqueteLock {
  readonly dev?: boolean;
  readonly devOptional?: boolean;
  readonly optional?: boolean;
}

interface PaqueteJson {
  readonly name?: string;
  readonly version?: string;
  readonly license?: string;
}

export interface LicenciaPaquete {
  readonly nombre: string;
  readonly version: string;
  /** La licencia que declara su package.json, o null si no la declara. */
  readonly licencia: string | null;
  /** El texto de su licencia: su archivo de licencia o la sección del README. Null si no trae ninguno. */
  readonly texto: string | null;
}

const ARCHIVO_LICENCIA = /^licen[cs]e(\.(md|txt))?$/i;

/** La sección «License» de un README, hasta el título siguiente del mismo nivel o mayor. */
export function seccionLicencia(readme: string): string | null {
  const lineas = readme.split('\n');
  const inicio = lineas.findIndex((linea) => /^#+\s*licen[cs]e\b/i.test(linea));
  if (inicio === -1) return null;
  const nivel = /^#+/.exec(lineas[inicio] ?? '')?.[0].length ?? 1;
  const fin = lineas.findIndex((linea, i) => i > inicio && (/^#+/.exec(linea)?.[0].length ?? Infinity) <= nivel);
  return lineas
    .slice(inicio, fin === -1 ? undefined : fin)
    .join('\n')
    .trim();
}

function textoLicencia(carpeta: string): string | null {
  const archivos = readdirSync(carpeta);
  const archivo = archivos.find((nombre) => ARCHIVO_LICENCIA.test(nombre));
  if (archivo !== undefined) return readFileSync(join(carpeta, archivo), 'utf8').trim();
  const readme = archivos.find((nombre) => /^readme(\.md)?$/i.test(nombre));
  return readme === undefined ? null : seccionLicencia(readFileSync(join(carpeta, readme), 'utf8'));
}

/** El texto del paquete. Si es GPL v2 y no trae su texto, se remite al del sitio, que es el mismo. */
function cuerpo(paquete: LicenciaPaquete): string {
  const partes = paquete.texto === null ? [] : [paquete.texto];
  const gpl = paquete.licencia?.startsWith('GPL-2.0') === true;
  if (gpl && !(paquete.texto ?? '').includes('GNU GENERAL PUBLIC LICENSE')) {
    partes.push('Es la GPL versión 2, la misma del archivo LICENSE del código del sitio.');
  }
  if (partes.length === 0) partes.push('El paquete no trae el texto de la licencia.');
  return partes.join('\n\n');
}

/** Las dependencias de producción, según package-lock.json: las que pueden ir en el sitio. */
export function paquetesDelSitio(raiz: string): LicenciaPaquete[] {
  const lock = JSON.parse(readFileSync(join(raiz, 'package-lock.json'), 'utf8')) as {
    readonly packages: Readonly<Record<string, PaqueteLock>>;
  };
  const paquetes: LicenciaPaquete[] = [];
  for (const [ruta, datos] of Object.entries(lock.packages)) {
    if (ruta === '' || datos.dev === true || datos.devOptional === true) continue;
    const carpeta = join(raiz, ruta);
    if (!existsSync(join(carpeta, 'package.json'))) {
      // Una dependencia opcional de otra plataforma no se instala.
      if (datos.optional === true) continue;
      throw new Error(`Falta ${ruta}: correr npm ci antes de compilar.`);
    }
    const json = JSON.parse(readFileSync(join(carpeta, 'package.json'), 'utf8')) as PaqueteJson;
    paquetes.push({
      nombre: json.name ?? ruta.replace(/^.*node_modules\//, ''),
      version: json.version ?? '?',
      licencia: json.license ?? null,
      texto: textoLicencia(carpeta),
    });
  }
  return paquetes.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function armarAviso(paquetes: readonly LicenciaPaquete[]): string {
  const partes = [
    'Mapa del tiempo: licencias de las librerías incluidas en el sitio',
    '',
    'El código del sitio está bajo la GPL versión 2 o posterior (archivo LICENSE del repositorio).',
    'Estas son las librerías de terceros que van dentro del sitio compilado, cada una con su licencia.',
    '',
  ];
  for (const paquete of paquetes) {
    partes.push(
      '='.repeat(72),
      `${paquete.nombre} ${paquete.version}`,
      `Licencia: ${paquete.licencia ?? 'su package.json no la declara; ver el texto de abajo'}`,
      '',
      cuerpo(paquete),
      '',
    );
  }
  return partes.join('\n');
}

/** Plugin de Vite: agrega el aviso a la compilación. */
export function licenciasTerceros(): Plugin {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  return {
    name: 'licencias-terceros',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: ARCHIVO_LICENCIAS, source: armarAviso(paquetesDelSitio(raiz)) });
    },
  };
}
