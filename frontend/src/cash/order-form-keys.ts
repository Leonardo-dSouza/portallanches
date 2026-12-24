// As teclas da comanda no PC (saíram de OrderForm.tsx em 2026-12-23): valem iguais nos dois layouts.
import type { FormEvent, KeyboardEvent } from 'react';
import type { CashShortcuts, Order } from '../api/types';
import { matchesShortcut } from './shortcut-keys';
import type { AddonPanelState } from './use-addon-panel';
import type { ConfirmTwice } from './use-confirm-twice';
import type { OrderFormState } from './use-order-form';
import type { OrderFormSetup } from './use-order-form-setup';

interface DeskKeysInput {
  setup: OrderFormSetup;
  editing: Order | null;
  adding?: Order | null;
}

/** Enter num campo da entrega vai para o próximo campo (como Tab), sem salvar pela metade. */
function focusNextField(form: HTMLFormElement, current: HTMLElement): void {
  const fields = [
    ...form.querySelectorAll<HTMLElement>('input:not([type=radio])'),
  ];
  fields[fields.indexOf(current) + 1]?.focus();
}

interface ShortcutTargets {
  form: OrderFormState;
  panel: AddonPanelState;
  clear: ConfirmTwice;
  editing: boolean;
  adding: boolean;
}

/** O que cada atalho de Cadastros → Comanda e ajustes faz (2026-10-15: teclas escolhidas). */
function runShortcut(action: keyof CashShortcuts, targets: ShortcutTargets) {
  const { form, panel, clear, editing, adding } = targets;
  if (action === 'save') void form.submit();
  if (action === 'toggleType' && !adding) form.toggleType();
  if (action === 'toggleDining' && !adding) form.toggleDining();
  if (action === 'addons') panel.openLast(form.items.lines);
  if (action === 'clearAll' && !editing) clear.press();
}

/**
 * Atalhos na captura: valem de qualquer campo, antes do Enter do Item ou do pagamento (senão
 * um Shift+Enter escolhido para salvar viraria "pôr o item").
 */
function shortcutHandler(shortcuts: CashShortcuts, targets: ShortcutTargets) {
  const actions = Object.keys(shortcuts) as (keyof CashShortcuts)[];
  return (event: KeyboardEvent<HTMLFormElement>) => {
    const action = actions.find((name) =>
      matchesShortcut(event, shortcuts[name]),
    );
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action !== 'clearAll') targets.clear.disarm();
    runShortcut(action, targets);
  };
}

/** Enter num campo da entrega vai ao próximo; qualquer outra tecla desarma o Limpar tudo. */
function fieldKeyHandler(clear: ConfirmTwice) {
  return (event: KeyboardEvent<HTMLFormElement>) => {
    clear.disarm();
    if (event.defaultPrevented) return;
    if (event.key !== 'Enter' || event.ctrlKey || event.shiftKey) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    focusNextField(event.currentTarget, event.target);
  };
}

/** @example <form onSubmit={submitHandler(form)} /> */
export function submitHandler(form: OrderFormState) {
  return (event: FormEvent) => {
    event.preventDefault();
    void form.submit();
  };
}

/**
 * As teclas da comanda no PC: atalhos na captura e o Enter que anda pelos campos.
 *
 * @example <form {...deskKeyHandlers({ setup, editing, adding }, useCashShortcuts())} />
 */
export function deskKeyHandlers(
  props: DeskKeysInput,
  shortcuts: CashShortcuts,
) {
  const { form, panel, clear } = props.setup;
  const targets = {
    form,
    panel,
    clear,
    editing: props.editing !== null,
    adding: Boolean(props.adding),
  };
  return {
    onKeyDownCapture: shortcutHandler(shortcuts, targets),
    onKeyDown: fieldKeyHandler(clear),
  };
}
