import { sateliteGeocolor } from './satelite-geocolor';
import { sateliteInfrarrojo } from './satelite-infrarrojo';
import type { CapaSatelite } from './tipos';

/** Capas de satélite disponibles, en el orden del selector. La primera es la de entrada. */
export const CAPAS_SATELITE: readonly CapaSatelite[] = [sateliteInfrarrojo, sateliteGeocolor];

export type { CapaSatelite } from './tipos';
