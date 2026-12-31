import { ACTION_PREFIX, type ActionChoice } from '../bot-actions.api.js';
import type { ActionDraft } from './expense-draft.js';

const VERBS = [
  'confirmar',
  'corrigir',
  'cancelar',
  'campo',
  'linha',
  'item',
  'lugar',
  'tipo',
  'tipos',
  'menu',
] as const;

export type ActionVerb = (typeof VERBS)[number];

/** O toque num botão ou numa linha de lista, e o resumo em que ele estava. */
export interface PressedAction {
  verb: ActionVerb;
  draftId: number;
  version: number;
  value: string;
}

const ACTION_ID = new RegExp(
  `^${ACTION_PREFIX}(${VERBS.join('|')}):(\\d{1,9}):(\\d{1,9})(?::(.{0,200}))?$`,
  'u',
);
const TITLE_MAX = 24;
const BUTTON_MAX = 20;
const DESCRIPTION_MAX = 72;

type DraftRef = Pick<ActionDraft, 'id' | 'version'>;

/** O menu e a ajuda não pertencem a um rascunho: a linha de uma lista antiga continua valendo. */
export const NO_DRAFT: DraftRef = { id: 0, version: 0 };

export const actionId = (
  { id, version }: DraftRef,
  verb: ActionVerb,
  value = '',
): string =>
  `${ACTION_PREFIX}${verb}:${id}:${version}${value ? `:${value}` : ''}`;

/**
 * @example parseAction('acao:tipo:5:2:3') // { verb: 'tipo', draftId: 5, version: 2, value: '3' }
 */
export function parseAction(id: string): PressedAction | null {
  const match = ACTION_ID.exec(id);
  if (!match) return null;
  const [, verb, draftId, version, value = ''] = match;
  return {
    verb: verb as ActionVerb,
    draftId: Number(draftId),
    version: Number(version),
    value,
  };
}

const cut = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/** Linha de lista; o nome que não cabe no título vai inteiro na descrição. */
export function listRow(id: string, name: string): ActionChoice {
  const title = cut(name, TITLE_MAX);
  if (title === name) return { id, title };
  return { id, title, description: cut(name, DESCRIPTION_MAX) };
}

/**
 * @example choiceButton('acao:lugar:5:2:Mercado', 'Mercado') // { id: 'acao:lugar:5:2:Mercado', title: 'Mercado' }
 */
export const choiceButton = (id: string, title: string): ActionChoice => ({
  id,
  title: cut(title, BUTTON_MAX),
});

/** Os três botões do resumo, presos à versão dele. */
export const summaryButtons = (draft: DraftRef): ActionChoice[] => [
  { id: actionId(draft, 'confirmar'), title: 'Confirmar' },
  { id: actionId(draft, 'corrigir'), title: 'Corrigir' },
  { id: actionId(draft, 'cancelar'), title: 'Cancelar' },
];
