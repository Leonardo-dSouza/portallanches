/** Tipos gravados na tabela `stock_movements`. */
export type StockMovementKind =
  | 'ENTRY'
  | 'COUNT'
  | 'REVERSAL'
  | 'SALE'
  | 'SALE_RETURN';

/** Movimentações do estoque de um insumo: GET /stock/supplies/:id/movements (inclui `CHECK`). */
export type SupplyMovementKind = StockMovementKind | 'CHECK';

export type MovementLink =
  | { kind: 'order'; orderId: number; businessDate: string }
  | { kind: 'expense'; expenseId: number; businessDate: string };

export interface StockMovementTotals {
  entered: string;
  sold: string;
  adjusted: string;
}

export interface SupplyMovementItem {
  id: number;
  kind: SupplyMovementKind;
  kindLabel: string;
  quantity: string;
  balanceAfter: string;
  origin: string | null;
  link: MovementLink | null;
  createdByName: string;
  createdAt: string;
}

export interface SupplyMovementsReport {
  supply: {
    id: number;
    name: string;
    countUnit: string;
  };
  totals: StockMovementTotals;
  movements: SupplyMovementItem[];
}
