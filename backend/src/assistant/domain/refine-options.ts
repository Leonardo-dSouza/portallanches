// Botões de refino montados pelo backend a partir do cartão (Etapa 1.5, seções 4 e 6). O modelo nunca escreve
// rótulo, id ou período de opção; o clique volta por REST e o servidor confere a opção gravada.
import type {
  AnswerOption,
  ItemKind,
  ItemRef,
} from '../contracts/answer-parts.js';
import { normalizeSearch } from './item-search.js';
import {
  monthName,
  monthRange,
  resolvePeriod,
  shiftMonth,
  type DateRange,
  type PeriodPreset,
} from './periods.js';

type PeriodOption = Extract<AnswerOption, { kind: 'period' }>;

const CUSTOM_PERIOD: AnswerOption = {
  id: 'custom',
  kind: 'custom_period',
  label: 'Outro período…',
};

function periodOption(
  id: string,
  label: string,
  range: DateRange,
  relative: boolean,
  today: string,
): PeriodOption {
  const period = { de: range.from, ate: range.to };
  return { id, kind: 'period', label, period, relative, createdOn: today };
}

function presetOption(preset: PeriodPreset, label: string, today: string) {
  return periodOption(
    preset,
    label,
    resolvePeriod({ preset }, today),
    true,
    today,
  );
}

function monthOption(month: string, today: string): PeriodOption {
  const name = monthName(month);
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  const relative = month === today.slice(0, 7);
  return periodOption(
    `mes-${month}`,
    label,
    monthRange(month, today),
    relative,
    today,
  );
}

/**
 * Até 5 botões de período: esta semana, últimas 4 semanas, mês atual, mês anterior e "Outro período…". Guardam
 * datas absolutas; o ativo é o que tem as datas do cartão.
 *
 * @example periodOptions('2026-12-20').map((o) => o.label) // ['Esta semana', 'Últimas 4 semanas', 'Dezembro', 'Novembro', 'Outro período…']
 */
export function periodOptions(today: string): AnswerOption[] {
  const thisMonth = today.slice(0, 7);
  return [
    presetOption('esta_semana', 'Esta semana', today),
    presetOption('ultimas_4_semanas', 'Últimas 4 semanas', today),
    monthOption(thisMonth, today),
    monthOption(shiftMonth(thisMonth, -1), today),
    CUSTOM_PERIOD,
  ];
}

function monthsBack(count: number, today: string): PeriodOption {
  const from = `${shiftMonth(today.slice(0, 7), 1 - count)}-01`;
  const label = `Últimos ${count} meses`;
  return periodOption(
    `ultimos_${count}_meses`,
    label,
    { from, to: today },
    true,
    today,
  );
}

/**
 * Intervalos da série por mês: 3 meses, 6 meses e, havendo venda, desde o início.
 *
 * @example monthlyOptions('2026-12-20', '2026-09-12').map((o) => o.label) // ['Últimos 3 meses', 'Últimos 6 meses', 'Desde o início']
 */
export function monthlyOptions(
  today: string,
  firstSaleDate: string | null,
): AnswerOption[] {
  const options = [monthsBack(3, today), monthsBack(6, today)];
  if (firstSaleDate === null) return options;
  const range = { from: firstSaleDate, to: today };
  return [
    ...options,
    periodOption('desde_o_inicio', 'Desde o início', range, true, today),
  ];
}

/**
 * Botão "Incluir …" para o que a análise de nomes deixou de fora (null sem nada de fora).
 *
 * @example includeOption([cocada], [1, 5]) // { id: 'include', kind: 'include', label: 'Incluir Doce Cocada', productIds: [1, 5, 9] }
 */
export function includeOption(
  leftOut: ItemRef[],
  currentIds: number[],
): AnswerOption | null {
  if (leftOut.length === 0) return null;
  const added = leftOut
    .map((item) => item.id)
    .filter((id) => !currentIds.includes(id));
  const label =
    leftOut.length === 1
      ? `Incluir ${leftOut[0].name}`
      : `Incluir os ${leftOut.length} de fora`;
  return {
    id: 'include',
    kind: 'include',
    label,
    productIds: [...currentIds, ...added],
  };
}

/**
 * "Não achei; quis dizer…?": cada sugestão vira um botão que refaz a consulta só com aquele item.
 *
 * @example suggestionOptions([leiteEmPo])[0] // { id: 'suggest-24', kind: 'include', label: 'Leite em Pó', productIds: [24] }
 */
export function suggestionOptions(
  suggestions: ItemRef[],
  itemKind: ItemKind = 'PRODUCT',
): AnswerOption[] {
  return suggestions.map((item) => ({
    id: `suggest-${item.id}`,
    kind: 'include',
    label: item.name,
    productIds: [item.id],
    ...(itemKind === 'SUPPLY' ? { itemKind } : {}),
  }));
}

/**
 * Botão "Lembrar que …": o segundo clique do dono grava o apelido (o modelo nunca cria apelido).
 *
 * @example rememberAliasOption('leite ninho', [leiteEmPo], 'SUPPLY').label // 'Lembrar que leite ninho é Leite em Pó'
 */
export function rememberAliasOption(
  query: string,
  picked: Pick<ItemRef, 'id' | 'name'>[],
  kind: ItemKind,
): AnswerOption {
  const alias = normalizeSearch(query);
  const label =
    picked.length === 1
      ? `Lembrar que ${alias} é ${picked[0].name}`
      : `Lembrar que ${alias} são estes ${picked.length}`;
  const itemIds = picked.map((item) => item.id);
  return {
    id: 'remember',
    kind: 'remember_alias',
    label,
    alias,
    itemKind: kind,
    itemIds,
  };
}
