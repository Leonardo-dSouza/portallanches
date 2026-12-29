import { GLOSSARY_TEXT } from '../../invoice-chat/domain/command-glossary.js';
import type { BotActionName } from '../bot-action-log.js';
import type { ActionChoice, ActionReply } from '../bot-actions.api.js';
import { actionId } from './action-buttons.js';
import { plainReply } from './expense-questions.js';
import { EDITS } from './typed-answer.js';

const GREETING =
  /^(?:(?:menu|oi+|ol[aá]|bom dia|boa tarde|boa noite)[\s!.,]*)+$/i;
const HELP = /^ajuda[\s!.]*$/i;

/** O menu não pertence a um rascunho: a linha de um menu antigo continua valendo. */
const NO_DRAFT = { id: 0, version: 0 };

const row = (value: string, title: string): ActionChoice => ({
  id: actionId(NO_DRAFT, 'menu', value),
  title,
});

/** Consultas do menu, como a pessoa escreveria ao assistente. */
export const MENU_QUESTIONS: Readonly<Record<string, string>> = {
  vendas: 'Quanto vendi hoje?',
  gastos: 'Quais foram os gastos de hoje?',
  estoque: 'O que está com estoque baixo?',
};

export const MENU_REPLY: ActionReply = {
  text: 'Oi! O que você quer fazer?',
  buttons: [],
  list: {
    button: 'Abrir menu',
    sections: [
      {
        title: 'Lançar',
        rows: [row('gasto', 'Gasto ou compra'), row('nota', 'Nota fiscal')],
      },
      {
        title: 'Consultar',
        rows: [
          row('vendas', 'Vendas de hoje'),
          row('gastos', 'Gastos de hoje'),
          row('estoque', 'Estoque baixo'),
        ],
      },
      { title: 'Mais', rows: [row('ajuda', 'Ajuda')] },
    ],
  },
};

const HELP_TEXT = [
  'Como lançar um gasto ou uma compra',
  'Escreva do seu jeito, e eu pergunto o que faltar. Por exemplo:',
  'Você: comprei 6 cocas',
  'Eu: Quanto foi, qual tamanho e em qual lugar?',
  'Você: 60 reais, de 2L e no Mercado Exemplo',
  'Eu: Posso gravar e adicionar no estoque?',
  'Você: sim',
  '',
  'Também dá para dizer tudo de uma vez:',
  '• gasto gelo 20 no Mercado Exemplo',
  '• comprei 2 caixas de refrigerante 90 desconto 10',
  '• comprei 6 coca 2L por 60, 8 de 1L por 56 no Mercado Exemplo',
  '• paguei 80 conserto da chapa: 80 é o que saiu do bolso',
  'Item com controle de estoque entra no saldo. Nada é gravado antes do seu sim ou do Confirmar.',
  '',
  'Para corrigir antes de confirmar, toque em Corrigir ou escreva:',
  ...EDITS.map(({ example, meaning }) => `• ${example}: ${meaning}`),
  '• cancelar: desiste do gasto',
  '',
  GLOSSARY_TEXT,
].join('\n');

/** Respostas fixas das linhas do menu. */
export const MENU_PAGES: Readonly<Record<string, ActionReply>> = {
  nota: plainReply('Mande a foto do QR Code do cupom.'),
  ajuda: plainReply(HELP_TEXT),
};

/**
 * Menu ou ajuda pedidos por escrito; nulo se o texto é outra coisa.
 *
 * @example pageOf('Bom dia!')?.name // 'menu'
 * @example pageOf('oi, quanto vendi?') // null
 */
export function pageOf(
  text: string,
): { name: BotActionName; reply: ActionReply } | null {
  const typed = text.trim();
  if (GREETING.test(typed)) return { name: 'menu', reply: MENU_REPLY };
  if (HELP.test(typed)) return { name: 'help', reply: MENU_PAGES.ajuda };
  return null;
}
