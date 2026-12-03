import type { OrderFiado } from './fiado-types';
import type { OrderItem, OrderItemInput } from './order-types';
import type {
  ExpenseInvoiceSummary,
  InvoiceStockChoice,
} from './invoice-types';
export type {
  ExpenseInvoiceDetail,
  ExpenseInvoiceSummary,
  InvoiceItem,
  InvoicePreview,
  InvoiceStockCandidate,
  InvoiceStockChoice,
  InvoiceSuggestion,
  InvoiceView,
  NfceInvoice,
} from './invoice-types';

export type UserRole = 'CAIXA' | 'ADMIN';

export interface SessionUser {
  id: number;
  name: string;
  role: UserRole;
}

export interface LoginResult {
  token: string;
  user: SessionUser;
}

/** iFood (2026-11-23): o entregador do iFood retira; sem endereço, taxa nem troco. */
export type OrderType = 'DELIVERY' | 'COUNTER' | 'IFOOD';

/** COMER no local ou VIAGEM no balcão (2026-11-08: a chapa precisa saber se embala). */
export type DiningOption = 'EAT_IN' | 'TAKEAWAY';

/** Entrega termina em Saiu para o caixa (2026-11-08, card 8; 2026-10-10). Balcão: Em preparo → Entregue. */
export type OrderStatus = 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED';
export type ClosingStatus = 'OPEN' | 'CLOSED';

/** Dinheiro sempre como texto com 2 casas (`"25.50"`), igual ao backend: nunca somado no cliente. */
export type Money = string;

export interface PaymentMethod {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
  /** Maquininha (Ton, PagBank): o pedido diz o meio usado nela. */
  isCardTerminal: boolean;
  /** Dinheiro: a entrega paga nela pode levar o "Troco para" (2026-10-10). */
  isCash: boolean;
  /** Fiado (2026-10-25): o pedido fica preso a um cliente e fora da gaveta até receber. */
  isFiado: boolean;
  /**
   * A forma do pedido iFood (2026-11-23), criada pela migração: a API grava sozinha no pedido do
   * iFood; nunca vira tecla de pagamento.
   */
  isIfood: boolean;
}

/** Meio usado na maquininha. */
export type PaymentMode = 'CREDIT' | 'DEBIT' | 'PIX';

/** Uma parte do pagamento dividido (card 2, 2026-11-08: soma no total do pedido). */
export interface PaymentPart {
  paymentMethodId: number;
  paymentMode: PaymentMode | null;
  amount: Money;
}

/** A parte como vai para a API: o meio só na maquininha. */
export interface PaymentPartInput {
  paymentMethodId: number;
  paymentMode?: PaymentMode;
  amount: Money;
}

export interface DeliveryZone {
  id: number;
  neighborhood: string;
  neighborhoodKey: string;
  fee: Money;
  active: boolean;
  /** O pedido para o bairro ganha o código de entrega (2026-11-21); só o admin liga. */
  requiresDeliveryCode: boolean;
}

/** Quantos clientes moram numa rua de um bairro (`GET /customers/street-zones`). */
export interface StreetZoneCount {
  street: string;
  deliveryZoneId: number;
  customers: number;
}

export interface ExpenseType {
  id: number;
  name: string;
  nameKey: string;
  active: boolean;
}

// Relatório da noite e do período em report-types.ts (2026-10-26); reexportados aqui.
export type {
  ClosingReport,
  DrawerCheck,
  DrawerCheckLine,
  DrawerCount,
  DrawerCountItem,
  DrawerReport,
  DrawerToCount,
  DrawerVerdict,
  PaymentMethodTotal,
  PaymentModeTotal,
  PeriodReport,
  PeriodTotals,
} from './report-types';

// Linhas do pedido (com adicionais e observação) ficam em order-types.ts; reexportadas aqui.
export type {
  OrderAddonInput,
  OrderItem,
  OrderItemInput,
  OrderRemoval,
  OrderItemLine,
} from './order-types';

// Movimentações do estoque em stock-movement-types.ts (2026-11-08); reexportadas aqui.
export type {
  MovementLink,
  StockMovementKind,
  StockMovementTotals,
  SupplyMovementItem,
  SupplyMovementKind,
  SupplyMovementsReport,
} from './stock-movement-types';

// Estoque e insumos em stock-types.ts; reexportados aqui.
export type {
  SaleProduct,
  StockCountItem,
  StockCountStatus,
  StockFlags,
  StockItem,
  StockLastMovement,
  StockOutItem,
  Supply,
  SupplyInput,
  SupplyPackage,
  SupplySection,
} from './stock-types';

export interface Order {
  id: number;
  /** Número do pedido no dia (#1, #2…), fixo: apagar um não renumera os outros. */
  dayNumber: number;
  status: OrderStatus;
  /** Quando foi lançado (ISO); a lista mostra a hora. */
  createdAt: string;
  /** Quando entrou no status atual (ISO): o "há 12 min" da lista. */
  statusChangedAt: string;
  /** Cancelado (2026-10-15): fica na lista (filtro Cancelados), fora dos totais. */
  canceledAt: string | null;
  cancelReason: string | null;
  /** Soma dos itens + taxa de entrega (calculado na API); nos importados, o valor da planilha. */
  amount: Money;
  /** Vazio só nos pedidos importados da planilha histórica. */
  items: OrderItem[];
  /** Nulos só em pedidos importados da planilha histórica (sem essa informação). */
  type: OrderType | null;
  /** Null também na conta aberta do balcão (paga no fim). */
  paymentMethodId: number | null;
  /** Só nas maquininhas. */
  paymentMode: PaymentMode | null;
  /** COMER no local ou VIAGEM; null na entrega e em pedidos antigos. */
  diningOption: DiningOption | null;
  deliveryZoneId: number | null;
  deliveryFee: Money | null;
  /** "Troco para" da entrega paga em dinheiro. */
  changeFor: Money | null;
  /** Cópia do cliente no lançamento (só em entregas); não muda se o cadastro mudar. */
  customerId: number | null;
  /** Na entrega, o do cliente; no balcão, o nome digitado (conta aberta ou "pelo nome"). */
  customerName: string | null;
  customerPhone: string | null;
  customerStreet: string | null;
  customerNumber: string | null;
  customerReference: string | null;
  /**
   * Os 4 dígitos que o cliente diz ao motoboy (2026-11-21): só na entrega para bairro com o
   * código ligado; null no resto e nos pedidos de antes. A API gera, a tela só mostra.
   */
  deliveryCode: string | null;
  /** Nº do pedido no app do iFood (2026-11-23); null fora do iFood ou quando não foi digitado. */
  ifoodCode: string | null;
  /** "Pagar em" do fiado; null sem data ou fora do fiado. */
  fiadoDueDate: string | null;
  /** Recebido, falta e quanto o cliente deve (2026-10-25); null fora do fiado. */
  fiado: OrderFiado | null;
  /** Partes do pagamento dividido (card 2, 2026-11-08: vazio = uma forma só). */
  paymentParts: PaymentPart[];
  /** Entrega já paga pelo cliente (2026-11-25: só na entrega; avisa o motoboy para não cobrar). */
  prepaid: boolean;
}

/** O preço não vai no corpo: a API usa o do cadastro (o caixa não altera preço). */
export interface OrderInput {
  items: OrderItemInput[];
  type: OrderType;
  /**
   * Null = conta aberta no balcão (exige `counterName`). Fica de fora no pagamento dividido: a
   * API recusa a forma única junto com as partes.
   */
  paymentMethodId?: number | null;
  /** Partes do pagamento dividido (2 ou mais, card 2); com elas, sem `paymentMode`. */
  paymentParts?: PaymentPartInput[];
  /** COMER no local ou VIAGEM (só no balcão; padrão VIAGEM na API se ausente). */
  diningOption?: DiningOption;
  /** Nome no balcão: quem pediu (obrigatório na conta aberta). No iFood, o cliente do app. */
  counterName?: string;
  /** Nº do pedido no app do iFood (opcional; só no tipo IFOOD). */
  ifoodCode?: string;
  /** "Troco para" da entrega paga em dinheiro. */
  changeFor?: Money;
  /** Obrigatório na maquininha; a API recusa nas outras formas. */
  paymentMode?: PaymentMode;
  /**
   * Obrigatório na entrega (o bairro e a taxa padrão vêm do cadastro) e no fiado do balcão (o
   * nome e o telefone vêm do cadastro; não vai junto com `counterName`).
   */
  customerId?: number;
  /** "Pagar em" do fiado (`AAAA-MM-DD`); ausente = sem data. A API recusa fora do fiado. */
  fiadoDueDate?: string;
  deliveryFee?: Money;
  /** Código de entrega no pedido; ausente = o padrão do bairro. A API recusa no balcão. */
  requiresDeliveryCode?: boolean;
  /** Edição que baixa o valor ou troca a forma fora da trava do caixa (2026-10-15). */
  managerPassword?: string;
  /** Entrega já paga pelo cliente (2026-11-25: recusado fora da entrega). */
  prepaid?: boolean;
}

/**
 * Cliente como a API grava. O endereço (rua, número e bairro) vai inteiro ou fica todo nulo: o
 * cliente do fiado no balcão (2026-10-25) é só nome e telefone.
 */
export interface CustomerInput {
  name: string;
  /** Só dígitos; null quando o pedido não trouxe telefone. */
  phone: string | null;
  street: string | null;
  /** Número da casa ("S/N" sem número); null só sem endereço. */
  number: string | null;
  /** Ponto de referência livre; null quando não informado. */
  reference: string | null;
  deliveryZoneId: number | null;
}

/** Sem endereço: o `number` também é nulo nos cadastrados antes do número existir (2026-10-08). */
export interface Customer extends CustomerInput {
  id: number;
}

export interface ExpenseItemInput {
  supplyId: number;
  typedAmount: string;
  packageName: string | null;
  expiresOn: string | null;
  enterStock: boolean;
  amount?: Money | null;
}

export interface ExpenseItemRecord {
  id: number;
  position: number;
  supplyId: number;
  supplyName: string;
  countUnit: string;
  typedAmount: string;
  packageName: string | null;
  quantity: string;
  /** Só vem para o admin; ausente para o CAIXA. */
  amount?: Money | null;
  expiresOn: string | null;
  enterStock: boolean;
}

export interface Expense {
  id: number;
  expenseTypeId: number;
  description: string | null;
  amount: Money;
  invoice: ExpenseInvoiceSummary | null;
  items?: ExpenseItemRecord[];
  /** Só vem para o admin; true se algum item ficou sem preço ou a soma difere do gasto. */
  priceReview?: boolean;
  canceledAt?: string | null;
  canceledById?: number | null;
}

export interface ExpenseInput {
  expenseTypeId: number;
  description?: string;
  amount: Money;
  /** Nota fiscal: texto = ler e prender; null = tirar; ausente = manter. */
  invoiceCode?: string | null;
  /** HTML salvo da nota, junto de `invoiceCode`. */
  invoicePage?: string;
  /** Itens da nota fora da lanchonete (2026-10-25): lista = trocar; ausente = manter. */
  outsidePositions?: number[];
  /** Quanto do desconto da nota é da lanchonete (2026-11-08). */
  businessDiscount?: Money;
  /** Itens digitados num gasto sem nota. */
  items?: ExpenseItemInput[];
  /** Itens da nota marcados para entrar no estoque ao salvar. */
  invoiceStock?: InvoiceStockChoice[];
}

export interface Closing {
  id: number;
  businessDate: string;
  status: ClosingStatus;
  openingCash: Money | null;
}

/** Intervalo inclusivo de datas `YYYY-MM-DD` (data local, sem fuso). */
export interface DateRange {
  from: string;
  to: string;
}

export type DayGroup = 'TUE_THU' | 'FRI_SUN';

/** Uma linha do histórico da diária: vale a partir de `effectiveFrom` até a próxima linha do mesmo grupo. */
export interface MotoboyRate {
  id: number;
  dayGroup: DayGroup;
  amount: Money;
  effectiveFrom: string;
  createdById: number;
}

export interface ProductCategory {
  id: number;
  name: string;
  sortOrder: number;
  active: boolean;
  /** Categoria de onde vêm os adicionais dos itens desta; null = não aceita adicionais. */
  addonCategoryId: number | null;
  /** Escolha obrigatória dos itens desta (o pão do artesanal, 2026-11-08); null = sem escolha. */
  choiceCategoryId: number | null;
  fixedCostPercent: string | null;
  profitPercent: string | null;
}

/** Produto de uma categoria na ordem das teclas da escolha (Cadastros → Categorias). */
export interface CategoryProductOrder {
  id: number;
  name: string;
  sortOrder: number;
  /** O inativo fica na lista (a API pede todos), mas não ganha tecla no caixa. */
  active: boolean;
}

/** Linha da composição como a API grava: insumo e quantidade na unidade de contagem dele. */
export interface ProductComponentInput {
  supplyId: number;
  /** Formato da API, com ponto e até 3 casas (`'0.036'`). */
  quantity: string;
}

export interface ProductInput {
  categoryId: number;
  /** Número do cardápio impresso (9 = X Salada); tradicional e artesanal dividem. */
  menuNumber: number | null;
  name: string;
  description: string | null;
  /** Preço de venda com 2 casas (`'17.80'`); null = ainda sem preço. */
  salePrice: string | null;
  /** Meta de lucro própria para o preço sugerido (`'10'`); null = a da categoria; ausente = mantém. */
  profitPercent?: string | null;
  /** Preço no app do iFood (2026-11-23); null = não vende no iFood; ausente = mantém. */
  ifoodPrice?: string | null;
  active: boolean;
  components?: ProductComponentInput[];
  /** Itens fixos do combo; vazio = produto comum. Combo não tem insumos nem número. */
  bundleItems: ProductBundleItemInput[];
}

/** Item do combo como a API grava: produto e quantidade inteira (1 a 99). */
export interface ProductBundleItemInput {
  productId: number;
  quantity: number;
}

/** Composição lida: vem com o nome, a unidade e o custo atual do insumo. */
export interface ProductComponent extends ProductComponentInput {
  supplyName: string;
  countUnit: string;
  unitCost: string | null;
}

/** Produto do cardápio; CMV calculado no servidor com o custo atual dos insumos. */
/** Insumo com baixa de um item no aviso do caixa: saldo atual e gasto por unidade. */
export interface SaleStockSupply {
  supplyId: number;
  supplyName: string;
  /** Saldo no sistema, quantidade com 3 casas ("0", "2.5"). */
  available: string;
  /** Quanto uma unidade do item gasta do insumo ("1", "0.25"). */
  perUnit: string;
}

/**
 * Item que o caixa pode lançar no dia escolhido (`GET /products/for-sale?date=`): ativo naquele
 * dia e com o preço daquele dia (caixa atrasado lançado depois do reajuste usa o preço antigo).
 */
export interface SaleMenuItem {
  id: number;
  name: string;
  menuNumber: number | null;
  categoryId: number;
  categoryName: string;
  /** Categoria de onde vêm os adicionais deste item; null = não aceita adicionais. */
  addonCategoryId: number | null;
  /** Categoria da escolha obrigatória (o pão do artesanal, 2026-11-08); null = sem escolha. */
  choiceCategoryId: number | null;
  /** Posição entre as opções da categoria: a tecla 1, 2, 3 da escolha. */
  sortOrder: number;
  /** Preço do dia, `'17.80'`; o caixa não altera. */
  salePrice: string;
  /** Preço no app do iFood (2026-11-23); null = fica fora do pedido iFood. */
  ifoodPrice: string | null;
  /** Unidades que o saldo do sistema ainda cobre, só abaixo do aviso (padrão 6); null = não mostrar. */
  stockLeft: number | null;
  /** Insumos do aviso ao lançar; vazio quando stockLeft === null. */
  stockSupplies: SaleStockSupply[];
  /** O que o caixa pode tirar do lanche; vazio nos outros itens. */
  removables: SaleRemovable[];
  /** Itens do combo na ordem gravada, para a comanda abrir o combo; vazio fora de combo. */
  bundleItems: SaleBundleItem[];
}

/** Item do combo no cardápio do caixa: nome, quantidade por combo e se é adicional (sem custo). */
export interface SaleBundleItem {
  name: string;
  quantity: number;
  addon: boolean;
}

/** Ingrediente que sai do lanche (sem embalagem e sem custo: isso vai para o caixa). */
export interface SaleRemovable {
  supplyId: number;
  name: string;
}

/** Insumo vendido além do saldo do sistema (o caixa avisa e a venda sai). */
export interface StockShortfall {
  supplyId: number;
  supplyName: string;
  /** Quanto faltou, na unidade de contagem. */
  missing: string;
}

/** Pedido recém-gravado: com o que o saldo do sistema não cobriu. */
export interface SavedOrder extends Order {
  stockShortfalls: StockShortfall[];
  /** Dia da noite em andamento: só nele o caixa imprime a comanda. */
  live: boolean;
}

/** "Leite condensado" → "LC" na comanda impressa; `to` vazio apaga a palavra (ex.: o "X"). */
export interface TicketAbbreviation {
  from: string;
  to: string;
}

/** Configurações que o dono muda pela tela (`GET/PUT /settings`). */
export interface AppSettings {
  /** O caixa mostra o saldo da bebida abaixo deste número; 0 = nunca. */
  lowStockWarning: number;
  /** Vai depois do nome do artesanal, na tela e na comanda (ex.: "Art"). */
  artisanalMark: string;
  /** Trocas de palavra inteira, só na comanda impressa. */
  ticketAbbreviations: TicketAbbreviation[];
  /** Teclas da comanda; a lista das permitidas espelha `ALLOWED_SHORTCUTS` do backend. */
  cashShortcuts: CashShortcuts;
  /** Minutos depois do lançamento em que o caixa cancela/diminui sem a senha do admin. */
  cashierFixMinutes: number;
  /** Lugar e liga/desliga das teclas A pagar e Dividir entre as formas (2026-11-10). */
  paymentKeyLayout: PaymentKeyLayout;
  /** Troco inicial sugerido na abertura do caixa (padrão R$ 30,00). */
  drawerOpeningDefault: Money;
  /** Diferença máxima aceita no dinheiro para considerar que o caixa bateu (padrão R$ 2,00). */
  drawerCashTolerance: Money;
  /** Margem de lucro desejada para vendas no iFood (padrão '10'). */
  ifoodProfitPercent: string;
  /** Percentual de comissão cobrado pelo iFood (padrão '28'). */
  ifoodCommissionPercent: string;
  /** Mensagem que o caixa copia ao confirmar a entrega com código; tem [CÓDIGO] (2026-11-21). */
  deliveryCodeConfirmMessage: string;
  /** Mensagem que o caixa copia quando a entrega com código sai (2026-11-21). */
  deliveryCodeRouteMessage: string;
}

/** Lugar de uma tecla especial na fileira das formas (0 = primeira) e se ela aparece no caixa. */
export interface SpecialPaymentKey {
  position: number;
  active: boolean;
}

/** A pagar (tecla 0) e Dividir (tecla D): não são formas no banco, só o lugar nas teclas. */
export interface PaymentKeyLayout {
  openAccount: SpecialPaymentKey;
  split: SpecialPaymentKey;
}

/** O que tem atalho na comanda (2026-10-15); as teclas do pagamento continuam fixas. */
export interface CashShortcuts {
  save: string;
  toggleType: string;
  toggleDining: string;
  addons: string;
  clearAll: string;
}

/** Item fixo de um combo, como o backend devolve. */
export interface ProductBundleItem {
  productId: number;
  productName: string;
  quantity: number;
  /** Item da categoria de adicionais (o cheddar do combo): sai com "+" no combo aberto. */
  addon: boolean;
}

export interface Product extends Omit<
  ProductInput,
  'components' | 'bundleItems'
> {
  id: number;
  categoryName: string;
  /** Meta de lucro própria; null = usa a da categoria. */
  profitPercent: string | null;
  /** Preço no app do iFood (2026-11-23); null = não vende no iFood. */
  ifoodPrice: string | null;
  components: ProductComponent[];
  /** Vazio = produto comum; com itens = combo (CMV da soma dos itens). */
  bundleItems: ProductBundleItem[];
  /** Reais com 2 casas. */
  cmv: string;
  /** False se algum insumo não tem custo (CMV abaixo do real). */
  cmvComplete: boolean;
  /** CMV ÷ preço em %, 1 casa (`'41.7'`); null sem preço. */
  cmvPercent: string | null;
}
