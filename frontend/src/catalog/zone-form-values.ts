import type { ZoneUpdate } from '../api/catalog-admin-api';
import type { DeliveryZone } from '../api/types';
import {
  feeForEditing,
  parseEntryName,
  parseZoneFee,
  type Parsed,
} from './catalog-values';

/** Os campos do bairro como texto digitado. */
export interface ZoneFormText {
  name: string;
  fee: string;
}

export const EMPTY_ZONE_TEXT: ZoneFormText = { name: '', fee: '' };

/** @example zoneTextOf(centro) // { name: 'Centro', fee: '5,00' } */
export function zoneTextOf(zone: DeliveryZone): ZoneFormText {
  return { name: zone.neighborhood, fee: feeForEditing(zone.fee) };
}

/** O bairro como está, para o PUT que muda um campo só (o PUT pede todos). */
export function zoneUpdateOf(zone: DeliveryZone): ZoneUpdate {
  return {
    neighborhood: zone.neighborhood,
    fee: zone.fee,
    active: zone.active,
    requiresDeliveryCode: zone.requiresDeliveryCode,
  };
}

/**
 * Nome e taxa digitados no formato de gravação; avisa o nome antes da taxa.
 *
 * @example parseZoneText({ name: 'Centro', fee: '5' }) // { ok: true, value: { neighborhood: 'Centro', fee: '5.00' } }
 */
export function parseZoneText(
  text: ZoneFormText,
): Parsed<Pick<ZoneUpdate, 'neighborhood' | 'fee'>> {
  const name = parseEntryName(text.name, 'nome do bairro');
  const fee = parseZoneFee(text.fee);
  if (!name.ok) return name;
  if (!fee.ok) return fee;
  return { ok: true, value: { neighborhood: name.value, fee: fee.value } };
}
