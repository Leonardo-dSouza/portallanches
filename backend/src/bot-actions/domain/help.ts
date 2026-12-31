import { GLOSSARY_TEXT } from '../../invoice-chat/domain/command-glossary.js';
import type { ActionReply } from '../bot-actions.api.js';
import { actionId, NO_DRAFT } from './action-buttons.js';
import { plainReply } from './expense-questions.js';
import { EDITS } from './typed-answer.js';

// A ajuda inteira era um texto só, comprido demais no celular (reclamação do usuário, 2026-12-30): agora vai só a do
// que está aberto, e o resto fica a um toque na lista.

/** O que está aberto na conversa e de qual dos dois o bot falou por último. */
export interface HelpMoment {
  hasExpense: boolean;
  hasInvoice: boolean;
  latest: 'expense' | 'invoice';
}

export type HelpTopic = 'open' | 'expense' | 'invoice';

const HELP =
  /^ajuda(?:\s+(?:(?:com|d[aeo]|n[ao]|a|o)\s+)?(?:(gasto|compra)|nota(?:\s+fiscal)?))?[\s!.]*$/i;

const START_EXPENSE = [
  '*Lançar gasto*',
  'Escreva do seu jeito, e eu pergunto o que faltar:',
  'Você: comprei 6 cocas',
  'Eu: Quanto foi, qual tamanho e em qual lugar?',
  'Você: 60 reais, de 2L e no Mercado Exemplo',
  'Eu: Posso gravar e adicionar no estoque?',
  'Você: sim',
  '',
  'Ou tudo de uma vez:',
  '*comprei 6 coca 2L por 60, 8 de 1L por 56*',
  '*paguei 80 conserto da chapa*: 80 é o que saiu do bolso',
].join('\n');

const FIX_EXPENSE = [
  '*Corrigir o gasto*',
  'Toque em Corrigir ou escreva:',
  '',
  ...EDITS.map(({ example, meaning }) => `*${example}*: ${meaning}`),
  '*cancelar*: desiste do gasto',
  '',
  'Tudo certo? Escreva *confirmar*.',
].join('\n');

const START_INVOICE = [
  '*Lançar nota*',
  'Mande a foto do QR Code do cupom.',
  '',
  'Se a foto não der certo, mande o link que a câmera do celular abre ou os 44 números da chave.',
  '',
  'Confira o resumo e toque em Confirmar.',
].join('\n');

const QUESTIONS = [
  '*Perguntas*',
  'Escreva como falaria:',
  '',
  '*quanto vendi hoje?*',
  '*quais foram os gastos de hoje?*',
  '*o que está com estoque baixo?*',
  '',
  'Para ver as opções, escreva *menu*.',
].join('\n');

const OVERVIEW = [
  '*Gasto ou compra*',
  'Escreva: *gasto gelo 20 no Mercado Exemplo*',
  '',
  '*Nota fiscal*',
  'Mande a foto do QR Code do cupom',
  '',
  '*Perguntas*',
  'Escreva: *quanto vendi hoje?*',
].join('\n');

const PAGES = [
  { value: 'ajuda-gasto', title: 'Lançar gasto', text: START_EXPENSE },
  { value: 'ajuda-corrigir', title: 'Corrigir o gasto', text: FIX_EXPENSE },
  { value: 'ajuda-nota', title: 'Lançar nota', text: START_INVOICE },
  { value: 'ajuda-itens', title: 'Corrigir a nota', text: GLOSSARY_TEXT },
  { value: 'ajuda-perguntas', title: 'Perguntas', text: QUESTIONS },
];

/** O detalhe de cada assunto, pelo valor da linha da lista. */
export const HELP_PAGES: Readonly<Record<string, ActionReply>> =
  Object.fromEntries(PAGES.map(({ value, text }) => [value, plainReply(text)]));

const OVERVIEW_REPLY: ActionReply = {
  text: OVERVIEW,
  buttons: [],
  list: {
    button: 'Ver detalhes',
    sections: [
      {
        rows: PAGES.map(({ value, title }) => ({
          id: actionId(NO_DRAFT, 'menu', value),
          title,
        })),
      },
    ],
  },
};

/**
 * De que ajuda a pessoa falou; nulo se o texto é outra coisa.
 *
 * @example helpTopicOf('ajuda gasto') // 'expense'
 */
export function helpTopicOf(text: string): HelpTopic | null {
  const match = HELP.exec(text.trim());
  if (!match) return null;
  if (match[1]) return 'expense';
  return /nota/i.test(match[0]) ? 'invoice' : 'open';
}

/**
 * Só a ajuda que serve agora: a do que está aberto, ou a visão geral com a lista de assuntos.
 *
 * @example helpReply('open', { hasExpense: false, hasInvoice: true, latest: 'invoice' }).text // '*Corrigir a nota*\n…'
 */
export function helpReply(topic: HelpTopic, moment: HelpMoment): ActionReply {
  const { hasExpense, hasInvoice, latest } = moment;
  if (topic === 'expense')
    return plainReply(hasExpense ? FIX_EXPENSE : START_EXPENSE);
  if (topic === 'invoice')
    return plainReply(hasInvoice ? GLOSSARY_TEXT : START_INVOICE);
  if (hasExpense && hasInvoice)
    return plainReply(
      latest === 'invoice'
        ? `${GLOSSARY_TEXT}\n\nDo gasto: *ajuda gasto*`
        : `${FIX_EXPENSE}\n\nDa nota: *ajuda nota*`,
    );
  if (hasInvoice) return plainReply(GLOSSARY_TEXT);
  return hasExpense ? plainReply(FIX_EXPENSE) : OVERVIEW_REPLY;
}
