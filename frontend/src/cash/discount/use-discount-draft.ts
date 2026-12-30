import { useState, type Dispatch, type SetStateAction } from 'react';
import type { DiscountKind, ProductCost } from '../../api/types';
import { typedMoney } from '../../api/money';
import type { OrderFormState } from '../use-order-form';
import {
  discountTargets,
  previewDiscount,
  typedChoice,
  type DiscountPreview,
  type DiscountTarget,
  type TypedChoice,
} from './discount-choice';
import type { DiscountTargetId } from './use-discount-window';

/** O que está escolhido na janela, antes de aplicar. */
export interface DiscountDraft {
  targets: DiscountTarget[];
  target: DiscountTarget;
  kind: DiscountKind | null;
  text: string;
  choice: TypedChoice;
  /** Há uma escolha nova que ainda não foi para a comanda. */
  pending: boolean;
  preview: DiscountPreview;
  /** O último valor pago pelo item escolhido. */
  cost: ProductCost | undefined;
  selectTarget(id: DiscountTargetId): void;
  selectKind(kind: DiscountKind): void;
  setText(text: string): void;
  apply(): void;
  remove(): void;
}

interface Selection {
  id: DiscountTargetId;
  kind: DiscountKind | null;
  text: string;
}

/** O desconto já escolhido nesta comanda volta como foi digitado; o do pedido salvo só aparece. */
function selectionOf(target: DiscountTarget): Selection {
  const { id, discount } = target;
  if (discount?.from !== 'typed') return { id, kind: null, text: '' };
  const text = discount.value === null ? '' : typedMoney(discount.value);
  return { id, kind: discount.kind, text };
}

function costOf(
  form: OrderFormState,
  costs: ProductCost[],
  id: DiscountTargetId,
): ProductCost | undefined {
  const line = form.items.lines.find((l) => l.id === id);
  return costs.find((cost) => cost.productId === line?.productId);
}

const sameChoice = (choice: TypedChoice, target: DiscountTarget): boolean =>
  choice.status === 'ready' &&
  JSON.stringify(choice.discount) === JSON.stringify(target.discount);

/** O alvo escolhido, o que foi digitado e o antes e depois, da comanda de agora. */
function viewOf(form: OrderFormState, selection: Selection) {
  const { values } = form;
  const { lines } = form.items;
  const targets = discountTargets(values, lines);
  const target = targets.find(({ id }) => id === selection.id) ?? targets[0];
  const choice = typedChoice(selection.kind, selection.text);
  const pending = choice.status === 'ready' && !sameChoice(choice, target);
  const discount =
    choice.status === 'ready' ? choice.discount : target.discount;
  const preview = previewDiscount(values, lines, target, discount);
  return { targets, target, choice, pending, preview };
}

type DraftView = ReturnType<typeof viewOf>;
type DraftActions = Pick<
  DiscountDraft,
  'selectTarget' | 'selectKind' | 'setText' | 'apply' | 'remove'
>;

/** O último valor pago como o caixa digita; vazio sem compra. */
const paidText = (cost: ProductCost | undefined): string =>
  cost ? typedMoney(cost.unitCost) : '';

/** O que as teclas e o campo da janela fazem. */
function actionsOf(
  form: OrderFormState,
  view: DraftView,
  cost: ProductCost | undefined,
  setSelection: Dispatch<SetStateAction<Selection>>,
): DraftActions {
  const { target, targets, choice, preview } = view;
  const { apply } = form.discountWindow;
  const { id } = target;
  return {
    selectTarget: (next) =>
      setSelection(selectionOf(targets.find((t) => t.id === next) ?? target)),
    selectKind: (kind) =>
      setSelection({ id, kind, text: kind === 'COST' ? paidText(cost) : '' }),
    setText: (text) => setSelection((current) => ({ ...current, text })),
    apply: () => {
      if (choice.status === 'ready' && !preview.problem)
        apply(id, choice.discount);
    },
    remove: () => {
      apply(id, null);
      setSelection({ id, kind: null, text: '' });
    },
  };
}

/**
 * A escolha em andamento na janela: trocar de alvo mostra o desconto dele, e "Preço de custo" já
 * vem com o último valor pago.
 *
 * @example const draft = useDiscountDraft(form, costs); draft.selectKind('GIFT'); draft.apply();
 */
export function useDiscountDraft(
  form: OrderFormState,
  costs: ProductCost[],
): DiscountDraft {
  const [selection, setSelection] = useState<Selection>(() =>
    selectionOf(discountTargets(form.values, form.items.lines)[0]),
  );
  const view = viewOf(form, selection);
  const cost = costOf(form, costs, view.target.id);
  const { kind, text } = selection;
  const actions = actionsOf(form, view, cost, setSelection);
  return { ...view, kind, text, cost, ...actions };
}
