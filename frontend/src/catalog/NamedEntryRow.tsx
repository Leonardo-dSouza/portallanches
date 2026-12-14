import type { ReactNode } from 'react';
import { EntryActions } from './EntryActions';
import { InactiveTag } from './InactiveTag';
import type { RowContext } from './use-row-action';
import {
  useNamedEntryEdit,
  type NamedEntryEditState,
  type NamedEntrySave,
} from './use-named-entry-edit';

export interface NamedEntry {
  id: number;
  name: string;
  active: boolean;
}

interface NamedEntryRowProps {
  entry: NamedEntry;
  /** Texto para mensagens e rótulos: "tipo de gasto", "forma de pagamento". */
  what: string;
  /** Prefixo do rótulo do campo em edição ("Nome do tipo" → "Nome do tipo Gás"). */
  fieldLabel: string;
  context: RowContext;
  save: NamedEntrySave;
  lockedReason?: string;
  /** Marca ao lado do nome (ex.: o ícone da maquininha). */
  badge?: ReactNode;
  /** Célula antes do nome (ex.: a tecla da forma de pagamento no caixa). */
  leadingCell?: ReactNode;
  /** Célula extra antes das ações (ex.: subir/descer a categoria). */
  orderControls?: ReactNode;
  /** Células extras depois da situação (ex.: os adicionais da categoria). */
  extraCells?: ReactNode;
}

function EntryNameCell({
  entry,
  edit,
  fieldLabel,
  badge,
}: {
  entry: NamedEntry;
  edit: NamedEntryEditState;
  fieldLabel: string;
  badge?: ReactNode;
}) {
  if (!edit.editing)
    return (
      <td>
        {entry.name}
        {badge}
        <InactiveTag active={entry.active} />
      </td>
    );
  return (
    <td>
      <input
        className="cell-input"
        aria-label={`${fieldLabel} ${entry.name}`}
        value={edit.text.name}
        onChange={(event) => edit.setText('name', event.target.value)}
      />
    </td>
  );
}

/** Linha de cadastro que só tem nome e situação (tipos de gasto, formas de pagamento, categorias). */
export function NamedEntryRow(props: NamedEntryRowProps) {
  const { entry } = props;
  const edit = useNamedEntryEdit(props);
  return (
    <tr data-inactive={!entry.active}>
      {props.leadingCell}
      <EntryNameCell
        entry={entry}
        edit={edit}
        fieldLabel={props.fieldLabel}
        badge={props.badge}
      />
      {props.extraCells}
      {props.orderControls && <td>{props.orderControls}</td>}
      <td className="row-actions">
        <EntryActions
          name={entry.name}
          editing={edit.editing}
          active={entry.active}
          busy={edit.busy}
          lockedReason={entry.active ? props.lockedReason : undefined}
          onEdit={edit.startEditing}
          onSave={() => void edit.save()}
          onCancel={edit.cancel}
          onToggleActive={edit.toggleActive}
        />
      </td>
    </tr>
  );
}
