import type {
  CashLayout,
  CashLayoutState,
} from '../cash-layout/cash-layout-context';

/** O layout do Caixa fixo num teste. */
export class FakeCashLayout implements CashLayoutState {
  readonly layout: CashLayout;

  constructor(layout: CashLayout) {
    this.layout = layout;
  }

  readonly fallBack = (): void => undefined;
}
