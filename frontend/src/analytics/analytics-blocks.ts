import {
  ChartColumn,
  CalendarDays,
  CreditCard,
  LayoutList,
  MapPin,
  ReceiptText,
  Trophy,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import type { SwitchOption } from '../components/SwitchRow';

export type AnalyticsBlockId =
  | 'fechamento'
  | 'noites'
  | 'produtos'
  | 'categorias'
  | 'bairros'
  | 'clientes'
  | 'semana'
  | 'pagamentos'
  | 'consumo'
  | 'gastos';

/** `day` = só na análise de um dia; `period` = só com várias noites; `any` = sempre. */
type BlockScope = 'day' | 'period' | 'any';

interface AnalyticsBlock extends SwitchOption<AnalyticsBlockId> {
  id: AnalyticsBlockId;
  scope: BlockScope;
}

const block = (
  id: AnalyticsBlockId,
  label: string,
  Icon: SwitchOption<AnalyticsBlockId>['Icon'],
  scope: BlockScope = 'any',
): AnalyticsBlock => ({ id, key: id, label, Icon, scope });

/** Os blocos na ordem da tela; o visor não entra (fica sempre). */
export const ANALYTICS_BLOCKS: readonly AnalyticsBlock[] = [
  block('fechamento', 'Fechamento do dia', ReceiptText, 'day'),
  block('noites', 'Noites', ChartColumn, 'period'),
  block('produtos', 'Mais vendidos', Trophy),
  block('categorias', 'Categorias', LayoutList),
  block('bairros', 'Bairros', MapPin),
  block('clientes', 'Clientes', Users),
  block('semana', 'Dias da semana', CalendarDays, 'period'),
  block('pagamentos', 'Pagamentos', CreditCard),
  // Num dia só, o consumo de cada um já está no fechamento (2026-10-23).
  block('consumo', 'Consumo interno', UtensilsCrossed, 'period'),
  // Pedido do usuário (2026-12-17). Num dia só, os gastos da noite já estão no fechamento.
  block('gastos', 'Gastos por tipo', Wallet, 'period'),
];

// Até 2026-10-23 a escolha guardava os blocos ligados, e um bloco novo nascia desligado para
// quem já tinha escolhido; desde então guarda os escondidos (o bloco novo aparece ligado).
const SHOWN_KEY = 'portallanches.analise.blocos';
const HIDDEN_KEY = 'portallanches.analise.blocos-escondidos';
/** Blocos que nasceram depois da escolha antiga: nela, aparecem ligados. */
const ADDED_AFTER_SHOWN_LIST = new Set<string>(['consumo', 'gastos']);
const KNOWN = new Set<string>(ANALYTICS_BLOCKS.map((b) => b.id));
const allBlocks = () => new Set(ANALYTICS_BLOCKS.map((b) => b.id));

/** Os blocos (na ordem da tela) que passam no filtro. */
const blocksWhere = (keep: (id: string) => boolean) =>
  new Set(ANALYTICS_BLOCKS.map((b) => b.id).filter(keep));

/** O pedaço do `localStorage` que a escolha usa (injetável nos testes). */
export interface BlockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Os blocos que se aplicam: o fechamento (pedidos, gastos e resumo) só num dia; as noites e
 * os dias da semana só com várias noites.
 */
export function blocksFor(singleDay: boolean): AnalyticsBlock[] {
  const hidden: BlockScope = singleDay ? 'period' : 'day';
  return ANALYTICS_BLOCKS.filter((b) => b.scope !== hidden);
}

function parseIds(raw: string): Set<string> | null {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return null;
  return new Set(parsed.filter((id) => KNOWN.has(id)));
}

/** A escolha guardada: a nova (escondidos), senão a antiga (ligados); null = nenhuma válida. */
function storedChoice(storage: BlockStorage): Set<AnalyticsBlockId> | null {
  const hiddenRaw = storage.getItem(HIDDEN_KEY);
  const hidden = hiddenRaw && parseIds(hiddenRaw);
  if (hidden) return blocksWhere((id) => !hidden.has(id));
  const shownRaw = storage.getItem(SHOWN_KEY);
  const shown = shownRaw && parseIds(shownRaw);
  if (!shown) return null;
  return blocksWhere((id) => shown.has(id) || ADDED_AFTER_SHOWN_LIST.has(id));
}

/**
 * Blocos ligados na última visita; sem escolha, escolha inválida ou navegador que recusa o
 * armazenamento, tudo ligado.
 *
 * @example readBlocks(window.localStorage).has('bairros') // true
 */
export function readBlocks(
  storage: BlockStorage | null,
): Set<AnalyticsBlockId> {
  try {
    return (storage && storedChoice(storage)) || allBlocks();
  } catch {
    return allBlocks();
  }
}

/** Guarda a escolha; se o navegador recusar, a tela segue funcionando sem lembrar. */
export function writeBlocks(
  storage: BlockStorage | null,
  shown: ReadonlySet<AnalyticsBlockId>,
): void {
  try {
    const hidden = [...blocksWhere((id) => !shown.has(id as AnalyticsBlockId))];
    storage?.setItem(HIDDEN_KEY, JSON.stringify(hidden));
  } catch {
    // Sem armazenamento (aba anônima, bloqueio): a escolha vale só até sair da tela.
  }
}
