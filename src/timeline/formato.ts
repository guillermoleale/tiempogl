// Formato de horas para mostrar. La conversión a hora local se hace acá; el eje
// del gráfico del panel la hace con la misma zona horaria (src/point/grafico.ts).
import { ZONA_HORARIA } from '../config';

const horaLocal = new Intl.DateTimeFormat('es-AR', {
  timeZone: ZONA_HORARIA,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const diaLocal = new Intl.DateTimeFormat('es-AR', {
  timeZone: ZONA_HORARIA,
  weekday: 'short',
  day: 'numeric',
});

const horaUtc = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** «14:20», en hora de Argentina. */
export function formatearHora(hora: Date): string {
  return horaLocal.format(hora);
}

/** «mar 22», en hora de Argentina. */
export function formatearDia(hora: Date): string {
  return diaLocal.format(hora).replace('.', '');
}

/** «mar 22, 14:20», en hora de Argentina. */
export function formatearDiaHora(hora: Date): string {
  return `${diaLocal.format(hora).replace('.', '')}, ${horaLocal.format(hora)}`;
}

const fechaUtc = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'UTC',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** «22/12 06:00 UTC»: para corridas, que se nombran por su hora UTC. */
export function formatearFechaUtc(hora: Date): string {
  return `${fechaUtc.format(hora).replace(',', '')} UTC`;
}

/** «17:20 UTC». */
export function formatearHoraUtc(hora: Date): string {
  return `${horaUtc.format(hora)} UTC`;
}

/** «hace 25 min», «hace 2 h 5 min» o «en 3 h». */
export function formatearDistancia(ahora: Date, hora: Date): string {
  const minutos = Math.round((ahora.getTime() - hora.getTime()) / 60_000);
  const total = Math.abs(minutos);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const texto = h === 0 ? `${String(m)} min` : m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`;
  return minutos >= 0 ? `hace ${texto}` : `en ${texto}`;
}
