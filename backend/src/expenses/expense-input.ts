import { BadRequestException } from '@nestjs/common';
import { parseBusinessDate } from '../closing/business-date.js';
import {
  firstRepeated,
  parseBoundedList,
  parseId,
  parseObject,
  parsePositionList,
  parseText,
} from '../common/input-parsers.js';
import { parseMoney } from '../common/money.js';
import { describeReceived } from '../common/received-value.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import type {
  InvoiceStockChoice,
  InvoiceSupplyLink,
} from '../purchases/invoice-stock-entry.js';
import {
  parseExpenseItemsInput,
  type ExpenseItemInput,
} from './expense-items-input.js';
import { parseItemDiscounts } from './item-discounts-input.js';
import type { ItemDiscount } from './outside-items.js';

const MAX_DESCRIPTION_LENGTH = 200;
// O link do QR Code da NFC-e tem ~150 caracteres; a folga cobre o formato v2 com hash.
const MAX_INVOICE_CODE_LENGTH = 500;
// A página da nota tem ~10 KB; 50+ itens ou o "Página completa" do navegador cabem com folga.
// Era 2.000.000 até 2026-11-15: o corpo dessas rotas passou a ter 3 MB (S-05/S-12), e o HTML com
// as aspas escapadas no JSON tem de caber nele.
const MAX_INVOICE_PAGE_LENGTH = 1_000_000;

/** Corpo de gasto já validado. */
export interface ExpenseInput {
  expenseTypeId: number;
  /** Observação opcional (ex.: nome do freelancer); null quando ausente. */
  description: string | null;
  amount: string;
  /** Nota fiscal (link ou chave): texto = ler e prender; null = tirar; ausente = manter. */
  invoiceCode?: string | null;
  /** HTML salvo da nota (vem com `invoiceCode`): lê dele, sem consultar a SEFAZ. */
  invoicePage?: string;
  /** Itens da nota fora da lanchonete (2026-10-25): lista = trocar as marcas; ausente = manter. */
  outsidePositions?: number[];
  /**
   * Descontos dos itens da nota, digitados do cupom (2026-12-19): lista = trocar todos; ausente =
   * manter. O desconto da lanchonete sai deles (não vem mais no corpo).
   */
  itemDiscounts?: ItemDiscount[];
  /** Itens digitados num gasto sem nota (decisão de 2026-12-02). */
  items?: ExpenseItemInput[];
  /** Itens da nota que entram no estoque ao salvar (decisão de 2026-12-02). */
  invoiceStock?: InvoiceStockChoice[];
}

/** Nota já lida, com as ligações escolhidas na conversa e ainda não gravadas. */
export interface ReadInvoice {
  invoice: PurchaseDocument;
  links: InvoiceSupplyLink[];
}

/** De onde vem a nota: consulta pelo código, HTML salvo no navegador ou nota já lida pelo bot. */
export type InvoiceSource =
  | { kind: 'code'; code: string }
  /** `expectedCode`: ao salvar, o arquivo tem de ser o da nota da prévia. */
  | { kind: 'page'; html: string; expectedCode: string | null }
  /** Só por dentro do backend (2026-12-23): a API nunca aceita uma nota pronta do navegador. */
  | ({ kind: 'read' } & ReadInvoice);

/** Pedido de prévia da nota; `expenseId` é o gasto em edição (a nota dele não conta como repetida). */
export interface InvoicePreviewInput {
  source: InvoiceSource;
  expenseId: number | null;
}

const isAbsent = (value: unknown): boolean =>
  value === undefined || value === null;

/** Campo opcional: ausente fica ausente; presente passa pelo parser. */
function parseIfPresent<T>(
  raw: unknown,
  parse: (value: unknown) => T,
): T | undefined {
  return raw === undefined ? undefined : parse(raw);
}

/** Itens digitados só valem em gasto sem nota: os dois juntos é 400. */
function parseTypedItems(
  raw: unknown,
  invoiceCode: string | null | undefined,
): ExpenseItemInput[] | undefined {
  const items = parseIfPresent(raw, parseExpenseItemsInput);
  if (items && items.length > 0 && typeof invoiceCode === 'string') {
    throw new BadRequestException(
      'Gasto com nota não leva itens digitados: esperado um dos dois',
    );
  }
  return items;
}

/**
 * Valida o corpo de um gasto vindo da API.
 *
 * @example parseExpenseInput({ expenseTypeId: 1, amount: 120 })
 */
export function parseExpenseInput(body: unknown): ExpenseInput {
  const fields = parseObject(body, 'gasto');
  const invoiceCode = parseInvoiceCode(fields.invoiceCode);
  const items = parseTypedItems(fields.items, invoiceCode);
  const invoiceStock = parseIfPresent(fields.invoiceStock, parseInvoiceStock);
  return {
    expenseTypeId: parseId(fields.expenseTypeId, 'expenseTypeId'),
    description: isAbsent(fields.description)
      ? null
      : parseText(fields.description, 'description', MAX_DESCRIPTION_LENGTH),
    amount: parseMoney(fields.amount, 'amount', false),
    invoiceCode,
    invoicePage: parseAttachedPage(fields.invoicePage, invoiceCode),
    outsidePositions: parseIfPresent(fields.outsidePositions, (raw) =>
      parsePositionList(raw, 'outsidePositions'),
    ),
    itemDiscounts: parseIfPresent(fields.itemDiscounts, (raw) =>
      parseItemDiscounts(raw, 'itemDiscounts'),
    ),
    items,
    invoiceStock,
  };
}

/** Campos da nota no corpo do gasto (ver ExpenseInput). */
export type ExpenseInvoiceFields = Pick<
  ExpenseInput,
  'invoiceCode' | 'invoicePage' | 'outsidePositions' | 'itemDiscounts'
>;

/** O corpo do gasto separado no registro, na nota, nos itens digitados e no estoque da nota. */
export interface SplitExpenseInput {
  data: Pick<ExpenseInput, 'expenseTypeId' | 'description' | 'amount'>;
  invoice: ExpenseInvoiceFields;
  items: ExpenseItemInput[] | undefined;
  invoiceStock: InvoiceStockChoice[];
}

/**
 * Separa o corpo já validado nas partes que o serviço trata uma a uma.
 *
 * @example splitExpenseInput(parseExpenseInput(body)).invoice.invoiceCode
 */
export function splitExpenseInput(input: ExpenseInput): SplitExpenseInput {
  const { expenseTypeId, description, amount, items, invoiceStock } = input;
  return {
    data: { expenseTypeId, description, amount },
    invoice: {
      invoiceCode: input.invoiceCode,
      invoicePage: input.invoicePage,
      outsidePositions: input.outsidePositions,
      itemDiscounts: input.itemDiscounts,
    },
    items,
    invoiceStock: invoiceStock ?? [],
  };
}

function parseInvoiceStock(raw: unknown): InvoiceStockChoice[] {
  const list = parseBoundedList(raw, 'invoiceStock', 0, 500);
  const parsed = list.map((entry, index) => {
    const obj = parseObject(entry, `item ${index + 1} do estoque da nota`);
    const expiresRaw = obj.expiresOn;
    const expiresOn =
      expiresRaw === undefined || expiresRaw === null || expiresRaw === ''
        ? null
        : parseInvoiceExpiresOn(expiresRaw, `invoiceStock[${index}].expiresOn`);
    return {
      position: parseId(obj.position, `invoiceStock[${index}].position`),
      expiresOn,
    };
  });
  const repeated = firstRepeated(parsed.map((p) => p.position));
  if (repeated !== undefined) {
    throw new BadRequestException(
      `Campo "invoiceStock" com a posição ${repeated} repetida: esperado cada item uma vez`,
    );
  }
  return parsed;
}

function parseInvoiceExpiresOn(raw: unknown, field: string): string {
  if (typeof raw === 'string') return parseBusinessDate(raw);
  throw new BadRequestException(
    `Campo "${field}" inválido: recebido ${describeReceived(raw)}, esperado data YYYY-MM-DD`,
  );
}

function parseInvoiceCode(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null) return raw;
  return parseText(raw, 'invoiceCode', MAX_INVOICE_CODE_LENGTH);
}

/** O HTML traz o CPF do consumidor: o erro diz o tamanho, nunca o conteúdo. */
function parsePageText(raw: unknown, field: string): string {
  if (typeof raw !== 'string' || raw.trim() === '')
    throw new BadRequestException(
      `Campo "${field}" inválido: esperado o HTML da nota`,
    );
  if (raw.length <= MAX_INVOICE_PAGE_LENGTH) return raw;
  throw new BadRequestException(
    `Campo "${field}" inválido: recebido ${raw.length} caracteres, esperado até ${MAX_INVOICE_PAGE_LENGTH}`,
  );
}

function parseAttachedPage(
  raw: unknown,
  invoiceCode: string | null | undefined,
): string | undefined {
  if (raw === undefined) return undefined;
  const page = parsePageText(raw, 'invoicePage');
  if (invoiceCode) return page;
  throw new BadRequestException(
    'Campo "invoicePage" inválido: esperado junto de "invoiceCode"',
  );
}

function parseInvoiceSource(fields: Record<string, unknown>): InvoiceSource {
  const hasPage = !isAbsent(fields.savedPage);
  if (hasPage && !isAbsent(fields.code))
    throw new BadRequestException(
      'Prévia da nota inválida: esperado um dos dois, "code" ou "savedPage"',
    );
  if (hasPage)
    return {
      kind: 'page',
      html: parsePageText(fields.savedPage, 'savedPage'),
      expectedCode: null,
    };
  return {
    kind: 'code',
    code: parseText(fields.code, 'code', MAX_INVOICE_CODE_LENGTH),
  };
}

/**
 * Valida o pedido de prévia da nota fiscal: o link ou a chave, ou o HTML salvo.
 *
 * @example parseInvoicePreviewInput({ code: 'https://…/qrcode?p=3526…' })
 */
export function parseInvoicePreviewInput(body: unknown): InvoicePreviewInput {
  const fields = parseObject(body, 'prévia da nota fiscal');
  return {
    source: parseInvoiceSource(fields),
    expenseId: isAbsent(fields.expenseId)
      ? null
      : parseId(fields.expenseId, 'expenseId'),
  };
}
