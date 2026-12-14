import type { CatalogAdminApi, ZoneUpdate } from '../api/catalog-admin-api';
import type { DeliveryZone } from '../api/types';
import { useRowAction, type RowContext, type RunRow } from './use-row-action';
import { useFormText, useRowEdit, type RowEditState } from './use-row-edit';
import {
  EMPTY_ZONE_TEXT,
  parseZoneText,
  zoneTextOf,
  zoneUpdateOf,
  type ZoneFormText,
} from './zone-form-values';

export interface ZoneEditArgs {
  zone: DeliveryZone;
  admin: Pick<CatalogAdminApi, 'updateDeliveryZone'>;
  context: RowContext;
}

export interface ZoneEditState extends RowEditState<ZoneFormText> {
  toggleActive(): Promise<void>;
  /** Liga/desliga o código de entrega do bairro (2026-11-21). */
  toggleCode(): Promise<void>;
}

/** Ativar/desativar e o código de entrega: gravam na hora, sem abrir a edição. */
function zoneRowKeys({ zone, admin }: ZoneEditArgs, run: RunRow) {
  const change = async (fields: Partial<ZoneUpdate>) => {
    const update = { ...zoneUpdateOf(zone), ...fields };
    await run(() => admin.updateDeliveryZone(zone.id, update));
  };
  return {
    toggleActive: () => change({ active: !zone.active }),
    toggleCode: () =>
      change({ requiresDeliveryCode: !zone.requiresDeliveryCode }),
  };
}

async function saveZoneText(
  { zone, admin, context }: ZoneEditArgs,
  text: ZoneFormText,
  run: RunRow,
): Promise<boolean> {
  const parsed = parseZoneText(text);
  if (!parsed.ok) {
    context.onError(parsed.error);
    return false;
  }
  const update = { ...zoneUpdateOf(zone), ...parsed.value };
  return run(() => admin.updateDeliveryZone(zone.id, update));
}

/**
 * Uma linha de Cadastros → Entregas → Bairros: editar nome e taxa, ativar e o código de entrega.
 *
 * @example const edit = useZoneEdit({ zone, admin, context }); void edit.toggleCode();
 */
export function useZoneEdit(args: ZoneEditArgs): ZoneEditState {
  const { row, run } = useRowEdit(
    () => zoneTextOf(args.zone),
    args.context,
    (text, runRow) => saveZoneText(args, text, runRow),
  );
  return { ...row, ...zoneRowKeys(args, run) };
}

/**
 * O formulário "Novo bairro": depois de criar, limpa os campos e chama `onCreated`.
 *
 * @example const form = useNewZone(context, (name, fee) => cash.createDeliveryZone(name, fee), focusName);
 */
export function useNewZone(
  context: RowContext,
  create: (neighborhood: string, fee: string) => Promise<unknown>,
  onCreated: () => void,
) {
  const { text, setText, replace } = useFormText(() => EMPTY_ZONE_TEXT);
  const { busy, run } = useRowAction(context);
  const submit = async () => {
    const parsed = parseZoneText(text);
    if (!parsed.ok) return context.onError(parsed.error);
    const { neighborhood, fee } = parsed.value;
    if (!(await run(() => create(neighborhood, fee)))) return;
    replace(EMPTY_ZONE_TEXT);
    onCreated();
  };
  return { text, setText, busy, submit };
}
