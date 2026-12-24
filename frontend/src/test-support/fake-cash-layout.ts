import type { CashLayout } from '../cash-layout/cash-layout-choice';
import type { CashLayoutState } from '../cash-layout/cash-layout-context';

/** O layout do Caixa fixo num teste: guarda as trocas pedidas e quem está pela metade. */
export class FakeCashLayout implements CashLayoutState {
  readonly available = true;
  readonly chosen: CashLayout[] = [];
  readonly drafts = new Set<string>();

  readonly layout: CashLayout;

  constructor(layout: CashLayout) {
    this.layout = layout;
  }

  readonly choose = (layout: CashLayout): void => {
    this.chosen.push(layout);
  };

  readonly hasDraft = (): boolean => this.drafts.size > 0;

  readonly reportDraft = (key: string, on: boolean): void => {
    if (on) this.drafts.add(key);
    else this.drafts.delete(key);
  };
}
