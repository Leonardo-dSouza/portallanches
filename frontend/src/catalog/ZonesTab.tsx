import { KeyRound } from 'lucide-react';
import { useRef } from 'react';
import type { CashApi } from '../api/cash-api';
import type { CatalogAdminApi } from '../api/catalog-admin-api';
import { formatMoney } from '../api/money';
import type { DeliveryZone } from '../api/types';
import { TextField } from '../components/TextField';
import type { SettingsApi } from '../api/settings-api';
import { CatalogTab } from './CatalogTab';
import { DeliveryCodeMessagesForm } from './DeliveryCodeMessagesForm';
import { EntryActions } from './EntryActions';
import { InactiveTag } from './InactiveTag';
import { NewEntryForm } from './NewEntryForm';
import { useCatalogList, type CatalogList } from './use-catalog-list';
import type { RowContext } from './use-row-action';
import { useNewZone, useZoneEdit, type ZoneEditState } from './use-zone-form';

function NewZoneForm({
  cash,
  context,
}: {
  cash: CashApi;
  context: RowContext;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const form = useNewZone(
    context,
    (neighborhood, fee) => cash.createDeliveryZone(neighborhood, fee),
    () => nameRef.current?.focus(),
  );
  return (
    <NewEntryForm
      title="Novo bairro"
      submitLabel="Adicionar bairro"
      busy={form.busy}
      onSubmit={() => void form.submit()}
    >
      <TextField
        label="Nome do bairro"
        ref={nameRef}
        value={form.text.name}
        onChange={(value) => form.setText('name', value)}
      />
      <TextField
        label="Taxa padrão"
        inputMode="decimal"
        value={form.text.fee}
        onChange={(value) => form.setText('fee', value)}
      />
    </NewEntryForm>
  );
}

function ZoneCells({
  zone,
  edit,
}: {
  zone: DeliveryZone;
  edit: ZoneEditState;
}) {
  if (!edit.editing)
    return (
      <>
        <td>
          {zone.neighborhood}
          <InactiveTag active={zone.active} />
        </td>
        <td className="num">{formatMoney(zone.fee)}</td>
      </>
    );
  return (
    <>
      <td>
        <input
          className="cell-input"
          aria-label={`Nome do bairro ${zone.neighborhood}`}
          value={edit.text.name}
          onChange={(event) => edit.setText('name', event.target.value)}
        />
      </td>
      <td className="num">
        <input
          className="cell-input cell-input-short"
          inputMode="decimal"
          aria-label={`Taxa de ${zone.neighborhood}`}
          value={edit.text.fee}
          onChange={(event) => edit.setText('fee', event.target.value)}
        />
      </td>
    </>
  );
}

/**
 * Liga/desliga do código de entrega (2026-11-21), na pílula do "Mostrar" do Cardápio: ligado
 * fica mostarda, para ver de relance os bairros com código.
 */
function ZoneCodeSwitch({
  zone,
  busy,
  onToggle,
}: {
  zone: DeliveryZone;
  busy: boolean;
  onToggle(): void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={zone.requiresDeliveryCode}
      aria-label={`Código de entrega em ${zone.neighborhood}`}
      className="menu-switch"
      disabled={busy}
      onClick={onToggle}
    >
      <KeyRound aria-hidden />
      {zone.requiresDeliveryCode ? 'Ligado' : 'Desligado'}
      <span className="menu-switch-track" aria-hidden />
    </button>
  );
}

function ZoneRow({
  zone,
  admin,
  context,
}: {
  zone: DeliveryZone;
  admin: CatalogAdminApi;
  context: RowContext;
}) {
  const edit = useZoneEdit({ zone, admin, context });
  return (
    <tr data-inactive={!zone.active}>
      <ZoneCells zone={zone} edit={edit} />
      <td>
        <ZoneCodeSwitch
          zone={zone}
          busy={edit.busy}
          onToggle={() => void edit.toggleCode()}
        />
      </td>
      <td className="row-actions">
        <EntryActions
          name={zone.neighborhood}
          editing={edit.editing}
          active={zone.active}
          busy={edit.busy}
          onEdit={edit.startEditing}
          onSave={() => void edit.save()}
          onCancel={edit.cancel}
          onToggleActive={() => void edit.toggleActive()}
        />
      </td>
    </tr>
  );
}

/**
 * Cadastros → Entregas → Bairros: a taxa padrão, o código de entrega de cada bairro e, embaixo,
 * as mensagens que o caixa copia nos pedidos com código (2026-11-21).
 */
export function ZonesTab({
  cash,
  admin,
  settings,
}: {
  cash: CashApi;
  admin: CatalogAdminApi;
  settings: SettingsApi;
}) {
  const list = useCatalogList(cash.listDeliveryZones);
  return (
    <>
      <ZoneList cash={cash} admin={admin} list={list} />
      <DeliveryCodeMessagesForm settings={settings} />
    </>
  );
}

function ZoneList({
  cash,
  admin,
  list,
}: {
  cash: CashApi;
  admin: CatalogAdminApi;
  list: CatalogList<DeliveryZone>;
}) {
  return (
    <CatalogTab
      noun="bairros"
      hint="Alterar a taxa vale para os próximos pedidos (pedidos antigos guardam a taxa que tinham). Renomear muda o nome também nos pedidos antigos. Com o código de entrega ligado, a entrega para o bairro ganha 4 dígitos na comanda, e o motoboy só entrega a quem disser o código."
      list={list}
      labelOf={(zone) => zone.neighborhood}
      columns={
        <>
          <th>Bairro</th>
          <th className="num">Taxa padrão</th>
          <th>Código de entrega</th>
          <th />
        </>
      }
      newLabel="Novo bairro"
      renderForm={(context) => <NewZoneForm cash={cash} context={context} />}
      renderRow={(zone, context) => (
        <ZoneRow key={zone.id} zone={zone} admin={admin} context={context} />
      )}
    />
  );
}
