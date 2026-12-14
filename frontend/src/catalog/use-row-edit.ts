import { useState } from 'react';
import { useRowAction, type RowContext, type RunRow } from './use-row-action';

/** Os campos de texto de um formulário de cadastro (o que está digitado em cada um). */
type FormText<T> = Record<keyof T, string>;

/**
 * Os campos digitados; `replace` troca todos de uma vez (abrir a edição, limpar depois de criar).
 *
 * @example const { text, setText } = useFormText(() => ({ name: '', fee: '' })); setText('fee', '5');
 */
export function useFormText<T extends FormText<T>>(initial: () => T) {
  const [text, replace] = useState(initial);
  const setText = (field: keyof T, value: string) =>
    replace((current) => ({ ...current, [field]: value }));
  return { text, setText, replace };
}

/** O que a linha em edição mostra e as teclas Editar, Cancelar e Salvar. */
export interface RowEditState<T extends FormText<T>> {
  editing: boolean;
  text: T;
  setText(field: keyof T, value: string): void;
  busy: boolean;
  startEditing(): void;
  cancel(): void;
  save(): Promise<void>;
}

/**
 * Uma linha de cadastro editável: Editar enche os campos com o gravado (`textOf`), Salvar chama
 * `saveText` e fecha a edição se deu certo. `run` serve às teclas que gravam sem editar.
 *
 * @example const { row, run } = useRowEdit(() => zoneTextOf(zone), context, (text, run) => save(text, run));
 */
export function useRowEdit<T extends FormText<T>>(
  textOf: () => T,
  context: RowContext,
  saveText: (text: T, run: RunRow) => Promise<boolean>,
): { row: RowEditState<T>; run: RunRow } {
  const [editing, setEditing] = useState(false);
  const { text, setText, replace } = useFormText(textOf);
  const { busy, run } = useRowAction(context);
  const row: RowEditState<T> = {
    editing,
    text,
    setText,
    busy,
    startEditing: () => {
      replace(textOf());
      setEditing(true);
    },
    cancel: () => setEditing(false),
    save: async () => {
      if (await saveText(text, run)) setEditing(false);
    },
  };
  return { row, run };
}
