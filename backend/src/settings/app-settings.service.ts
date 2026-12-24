import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { parseObject } from '../common/input-parsers.js';
import {
  APP_SETTINGS_REPOSITORY,
  type AppSettingsRepository,
} from './app-settings-repository.js';
import {
  parseCashShortcuts,
  readStoredShortcuts,
  type CashShortcuts,
} from './cash-shortcuts.js';
import {
  parsePaymentKeyLayout,
  readStoredPaymentKeyLayout,
  type PaymentKeyLayout,
} from './payment-key-layout.js';
import {
  ORDER_WAIT_LIMITS_KEY,
  parseOrderWaitLimits,
  readStoredOrderWaitLimits,
  type OrderWaitLimits,
} from './order-wait-limits.js';
import {
  DRAWER_CASH_TOLERANCE_KEY,
  DRAWER_OPENING_DEFAULT_KEY,
  parseDrawerCashTolerance,
  parseDrawerOpeningDefault,
  readStoredDrawerCashTolerance,
  readStoredDrawerOpeningDefault,
} from './drawer-settings.js';
import {
  DELIVERY_CODE_CONFIRM_MESSAGE_KEY,
  DELIVERY_CODE_ROUTE_MESSAGE_KEY,
  parseDeliveryCodeConfirmMessage,
  parseDeliveryCodeRouteMessage,
  readStoredDeliveryCodeConfirmMessage,
  readStoredDeliveryCodeRouteMessage,
} from './delivery-code-messages.js';
import {
  IFOOD_COMMISSION_PERCENT_KEY,
  IFOOD_PROFIT_PERCENT_KEY,
  parseIfoodCommissionPercent,
  parseIfoodProfitPercent,
  readStoredIfoodCommissionPercent,
  readStoredIfoodProfitPercent,
} from './ifood-settings.js';
import {
  DEFAULT_ARTISANAL_MARK,
  parseArtisanalMark,
  parseTicketAbbreviations,
  readStoredAbbreviations,
  type TicketAbbreviation,
} from './ticket-settings.js';
import { describeReceived } from '../common/received-value.js';

const LOW_STOCK_WARNING_KEY = 'low_stock_warning';
const ARTISANAL_MARK_KEY = 'ticket_artisanal_mark';
const ABBREVIATIONS_KEY = 'ticket_abbreviations';
const SHORTCUTS_KEY = 'cash_shortcuts';
const CASHIER_FIX_MINUTES_KEY = 'cashier_fix_minutes';
const PAYMENT_KEY_LAYOUT_KEY = 'payment_key_layout';
/** Pedido do usuário (2026-10-09): o caixa mostra o saldo da bebida com menos de 6. */
const DEFAULT_LOW_STOCK_WARNING = 6;
const MAX_LOW_STOCK_WARNING = 999;
/** Trava do caixa (2026-10-15): até 15 min do lançamento ele cancela/diminui sem a senha. */
const DEFAULT_CASHIER_FIX_MINUTES = 15;
const MAX_CASHIER_FIX_MINUTES = 120;

/** Token de quem só lê as configurações (o cardápio do caixa lê o aviso de saldo). */
export const SETTINGS_READER = Symbol('SETTINGS_READER');

export interface SettingsReader {
  read(): Promise<AppSettings>;
}

/** Opções que o dono muda pela tela. */
export interface AppSettings {
  /** O caixa mostra o saldo do item abaixo deste número; 0 = nunca. */
  lowStockWarning: number;
  /** Vai depois do nome do artesanal, na tela e na comanda (ex.: "Art"). */
  artisanalMark: string;
  /** Trocas de palavra só na comanda impressa ("Leite condensado" → "LC"). */
  ticketAbbreviations: TicketAbbreviation[];
  /** Teclas de Salvar, Trocar tipo, Adicionais e Limpar tudo na comanda. */
  cashShortcuts: CashShortcuts;
  /** Minutos depois do lançamento em que o caixa cancela/diminui sem a senha do admin. */
  cashierFixMinutes: number;
  /** Lugar e liga/desliga das teclas A pagar e Dividir entre as formas (2026-11-10). */
  paymentKeyLayout: PaymentKeyLayout;
  /** Troco inicial padrão da gaveta no início da noite (2026-11-12). */
  drawerOpeningDefault: string;
  /** Tolerância aceita na conferência do dinheiro físico (2026-11-12). */
  drawerCashTolerance: string;
  /** Margem de lucro desejada para vendas no iFood (padrão '10'). */
  ifoodProfitPercent: string;
  /** Percentual de comissão cobrado pelo iFood (padrão '28'). */
  ifoodCommissionPercent: string;
  /** Mensagem do código de entrega ao confirmar o pedido, com [CÓDIGO] (2026-11-21). */
  deliveryCodeConfirmMessage: string;
  /** Mensagem do código de entrega quando o pedido sai (2026-11-21). */
  deliveryCodeRouteMessage: string;
  /** Minutos em preparo até o pedido ficar demorando e atrasado no quadro (2026-12-23). */
  orderWaitLimits: OrderWaitLimits;
}

/** Inteiro de 0 a `max`; `zero` diz o que o 0 quer dizer, para a mensagem. */
function parseWholeUpTo(
  raw: unknown,
  field: keyof AppSettings,
  max: number,
  zero: string,
): number {
  const ok = typeof raw === 'number' && Number.isInteger(raw);
  if (ok && raw >= 0 && raw <= max) return raw;
  throw new BadRequestException(
    `Campo "${field}" inválido: recebido ${describeReceived(raw)}, esperado inteiro de 0 a ${max} (0 = ${zero})`,
  );
}

/** Número gravado como texto; ausente (ou estragado) vira o padrão. */
function storedWhole(stored: string | null, fallback: number): number {
  const value = Number(stored);
  return stored === null || !Number.isInteger(value) ? fallback : value;
}

/** Como cada campo do PUT vira texto na tabela; validar tudo antes de gravar qualquer um. */
const WRITERS: Record<
  keyof AppSettings,
  { key: string; serialize(raw: unknown): string }
> = {
  lowStockWarning: {
    key: LOW_STOCK_WARNING_KEY,
    serialize: (raw) =>
      String(
        parseWholeUpTo(
          raw,
          'lowStockWarning',
          MAX_LOW_STOCK_WARNING,
          'nunca mostrar',
        ),
      ),
  },
  artisanalMark: { key: ARTISANAL_MARK_KEY, serialize: parseArtisanalMark },
  ticketAbbreviations: {
    key: ABBREVIATIONS_KEY,
    serialize: (raw) => JSON.stringify(parseTicketAbbreviations(raw)),
  },
  cashShortcuts: {
    key: SHORTCUTS_KEY,
    serialize: (raw) => JSON.stringify(parseCashShortcuts(raw)),
  },
  cashierFixMinutes: {
    key: CASHIER_FIX_MINUTES_KEY,
    serialize: (raw) =>
      String(
        parseWholeUpTo(
          raw,
          'cashierFixMinutes',
          MAX_CASHIER_FIX_MINUTES,
          'sempre pedir a senha do admin',
        ),
      ),
  },
  paymentKeyLayout: {
    key: PAYMENT_KEY_LAYOUT_KEY,
    serialize: (raw) => JSON.stringify(parsePaymentKeyLayout(raw)),
  },
  drawerOpeningDefault: {
    key: DRAWER_OPENING_DEFAULT_KEY,
    serialize: parseDrawerOpeningDefault,
  },
  drawerCashTolerance: {
    key: DRAWER_CASH_TOLERANCE_KEY,
    serialize: parseDrawerCashTolerance,
  },
  ifoodProfitPercent: {
    key: IFOOD_PROFIT_PERCENT_KEY,
    serialize: parseIfoodProfitPercent,
  },
  ifoodCommissionPercent: {
    key: IFOOD_COMMISSION_PERCENT_KEY,
    serialize: parseIfoodCommissionPercent,
  },
  deliveryCodeConfirmMessage: {
    key: DELIVERY_CODE_CONFIRM_MESSAGE_KEY,
    serialize: parseDeliveryCodeConfirmMessage,
  },
  deliveryCodeRouteMessage: {
    key: DELIVERY_CODE_ROUTE_MESSAGE_KEY,
    serialize: parseDeliveryCodeRouteMessage,
  },
  orderWaitLimits: {
    key: ORDER_WAIT_LIMITS_KEY,
    serialize: (raw) => JSON.stringify(parseOrderWaitLimits(raw)),
  },
};

/** Como cada campo volta da tabela; ausente ou inválido cai no padrão de cada um. */
const READERS: {
  [K in keyof AppSettings]: (stored: string | null) => AppSettings[K];
} = {
  lowStockWarning: (stored) => storedWhole(stored, DEFAULT_LOW_STOCK_WARNING),
  artisanalMark: (stored) => stored ?? DEFAULT_ARTISANAL_MARK,
  ticketAbbreviations: readStoredAbbreviations,
  cashShortcuts: readStoredShortcuts,
  cashierFixMinutes: (stored) =>
    storedWhole(stored, DEFAULT_CASHIER_FIX_MINUTES),
  paymentKeyLayout: readStoredPaymentKeyLayout,
  drawerOpeningDefault: readStoredDrawerOpeningDefault,
  drawerCashTolerance: readStoredDrawerCashTolerance,
  ifoodProfitPercent: readStoredIfoodProfitPercent,
  ifoodCommissionPercent: readStoredIfoodCommissionPercent,
  deliveryCodeConfirmMessage: readStoredDeliveryCodeConfirmMessage,
  deliveryCodeRouteMessage: readStoredDeliveryCodeRouteMessage,
  orderWaitLimits: readStoredOrderWaitLimits,
};

function storedChanges(body: unknown): [string, string][] {
  const fields = parseObject(body, 'configurações');
  const names = Object.keys(WRITERS) as (keyof AppSettings)[];
  const changes = names
    .filter((name) => fields[name] !== undefined)
    .map((name): [string, string] => [
      WRITERS[name].key,
      WRITERS[name].serialize(fields[name]),
    ]);
  if (changes.length > 0) return changes;
  throw new BadRequestException(
    `Corpo inválido: recebido ${describeReceived(body)}, esperado ao menos um de ${names.slice(0, -1).join(', ')} ou ${names.at(-1)}`,
  );
}

/**
 * Configurações gerais: o aviso de saldo do caixa, a comanda (marca do artesanal e
 * abreviações), os atalhos e a trava do caixa. O PUT é parcial: cada tela manda só o que é dela.
 *
 * @example (await service.read()).artisanalMark // 'Art'
 */
@Injectable()
export class AppSettingsService implements SettingsReader {
  constructor(
    @Inject(APP_SETTINGS_REPOSITORY)
    private readonly settings: AppSettingsRepository,
  ) {}

  async read(): Promise<AppSettings> {
    const names = Object.keys(READERS) as (keyof AppSettings)[];
    const stored = await Promise.all(
      names.map((name) => this.settings.get(WRITERS[name].key)),
    );
    const fields = names.map((name, i) => [name, READERS[name](stored[i])]);
    return Object.fromEntries(fields) as AppSettings;
  }

  async update(body: unknown): Promise<AppSettings> {
    for (const [key, value] of storedChanges(body)) {
      await this.settings.set(key, value);
    }
    return this.read();
  }
}
