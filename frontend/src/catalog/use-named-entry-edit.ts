import { parseEntryName } from './catalog-values';
import type { RowContext, RunRow } from './use-row-action';
import { useRowEdit, type RowEditState } from './use-row-edit';

/** O que a linha grava: o nome e a situação, sempre os dois. */
export type NamedEntrySave = (next: {
  name: string;
  active: boolean;
}) => Promise<unknown>;

export interface NamedEntryEditArgs {
  entry: { name: string; active: boolean };
  /** Texto das mensagens: "tipo de gasto", "forma de pagamento". */
  what: string;
  context: RowContext;
  save: NamedEntrySave;
}

export interface NamedEntryEditState extends RowEditState<{ name: string }> {
  toggleActive(): void;
}

async function saveEntryName(
  { entry, what, context, save }: NamedEntryEditArgs,
  name: string,
  run: RunRow,
): Promise<boolean> {
  const parsed = parseEntryName(name, `nome da ${what}`);
  if (!parsed.ok) {
    context.onError(parsed.error);
    return false;
  }
  return run(() => save({ name: parsed.value, active: entry.active }));
}

/**
 * Linha de cadastro só com nome e situação: editar o nome e ativar/desativar.
 *
 * @example const edit = useNamedEntryEdit({ entry, what: 'tipo de gasto', context, save });
 */
export function useNamedEntryEdit(
  args: NamedEntryEditArgs,
): NamedEntryEditState {
  const { entry, save } = args;
  const { row, run } = useRowEdit(
    () => ({ name: entry.name }),
    args.context,
    (text, runRow) => saveEntryName(args, text.name, runRow),
  );
  const toggle = { name: entry.name, active: !entry.active };
  return { ...row, toggleActive: () => void run(() => save(toggle)) };
}
