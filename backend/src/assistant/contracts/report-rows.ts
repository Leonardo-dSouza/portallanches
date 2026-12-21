// Linhas dos cartões que cobrem a tela Análise e Custos (Etapa 1.6). Saídas das ferramentas e cartões usam as
// mesmas linhas: o número que o modelo lê é o que o dono vê.

export type NeighborhoodRow = {
  neighborhood: string;
  deliveries: number;
  revenue: string;
};

export type DailyRow = {
  businessDate: string;
  weekday: string;
  orders: number;
  revenue: string;
};

export type RankedProductRow = {
  name: string;
  categoryName: string;
  quantity: number;
  revenue: string;
};

export type CategoryRow = {
  categoryName: string;
  quantity: number;
  revenue: string;
};

export type WeekdayRow = {
  weekday: string;
  nights: number;
  orders: number;
  revenue: string;
  averageOrders: string;
  averageRevenue: string;
};

export type SalesFigures = {
  orders: number;
  revenue: string;
  averageTicket: string;
  counter: number;
  deliveries: number;
  deliveryFees: string;
};

/** Variação em %; nula quando o período anterior foi zero. */
export type SalesChange = {
  revenue: string | null;
  orders: string | null;
  averageTicket: string | null;
  deliveries: string | null;
};

export type IfoodFigures = {
  orders: number;
  gross: string;
  commission: string;
  net: string;
};

export type ExpenseTypeRow = { name: string; count: number; total: string };

/** Fica fora da soma dos gastos: diária e taxa são acerto da noite, não lançamento. */
export type MotoboyFigures = {
  dailyRates: string;
  deliveryFees: string;
  totalCost: string;
};

export type ProductCostLine = {
  id: number;
  name: string;
  salePrice: string | null;
  cmv: string;
  cmvComplete: boolean;
  cmvPercent: string | null;
  profit: string | null;
  marginPercent: string | null;
  profitTarget: string | null;
  belowTarget: boolean;
};
