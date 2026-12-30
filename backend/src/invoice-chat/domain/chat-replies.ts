import { brl } from '../../assistant/domain/card-format.js';
import type { InvoiceReply } from '../invoice-chat.api.js';
import type { InvoiceDraft } from './draft-choices.js';

export const NO_OPEN_INVOICE = 'Não há nota aberta. Mande a foto do cupom.';
export const CLOSED_INVOICE = 'Essa nota já foi encerrada.';
export const FAILED_INVOICE =
  'Não consegui tratar a nota agora. Tente de novo daqui a pouco.';
export const OLD_BUTTON = 'Esse botão era de um resumo antigo. O atual é este:';
export const ALREADY_OPEN = 'Essa nota já está aberta:';
export const NEXT_UNSEEN =
  'Esta é a próxima nota. Confira antes de confirmar ou cancelar:';
export const ALL_OUTSIDE =
  'Da última vez, todos os itens desta nota ficaram fora da lanchonete. Se algum for da lanchonete, lance pelo Caixa.';

/** O exemplo é um comando de gasto que funciona: ver bot-actions/domain/expense-command.ts. */
export const PASTED_RECEIPT =
  'Isso parece um cupom colado. Ainda não lanço nota por texto, e nada foi gravado.\n\nMande a foto do QR Code do cupom ou escreva o gasto, como:\ngastei 35,90 no Mercado Exemplo';

const BUTTON_ID = /^nota:(confirmar|cancelar):(\d{1,9}):(\d{1,9})$/;

/** O toque num botão: a ação e o resumo em que ele estava. */
export interface PressedButton {
  action: 'confirmar' | 'cancelar';
  draftId: number;
  version: number;
}

/**
 * @example parseButton('nota:confirmar:5:2') // { action: 'confirmar', draftId: 5, version: 2 }
 */
export function parseButton(id: string): PressedButton | null {
  const match = BUTTON_ID.exec(id);
  if (!match) return null;
  const [, action, draftId, version] = match;
  return {
    action: action as PressedButton['action'],
    draftId: Number(draftId),
    version: Number(version),
  };
}

/** Os dois botões do resumo, presos à versão dele. */
export const buttonsOf = ({
  id,
  version,
}: InvoiceDraft): InvoiceReply['buttons'] => [
  { id: `nota:confirmar:${id}:${version}`, title: 'Confirmar' },
  { id: `nota:cancelar:${id}:${version}`, title: 'Cancelar' },
];

/** Resposta só de texto. */
export const plainReply = (text: string): InvoiceReply => ({
  text,
  buttons: [],
});

/** Um texto antes de outra resposta, que mantém os botões. Com a lista, ele abre a primeira mensagem. */
export const prefixed = (text: string, reply: InvoiceReply): InvoiceReply =>
  reply.note === undefined
    ? { ...reply, text: `${text}\n\n${reply.text}` }
    : { ...reply, note: `${text}\n\n${reply.note}` };

/**
 * Para a correção fora do formato, com nota aberta.
 *
 * @example unclearText('fora 4 (o item 4 não é da lanchonete)') // 'Não entendi, e a nota não mudou.\nFormato certo: …'
 */
export const unclearText = (format: string): string =>
  `Não entendi, e a nota não mudou.\nFormato certo: ${format}.\nPara várias correções, mande uma por linha. Se era uma pergunta, termine com "?".`;

/**
 * @example typeListText([{ name: 'Gás' }]) // 'Tipos de gasto:\n1. Gás\n…'
 */
export function typeListText(types: readonly { name: string }[]): string {
  const lines = types.map(({ name }, index) => `${index + 1}. ${name}`);
  return [
    'Tipos de gasto:',
    ...lines,
    '',
    'Para escolher, escreva tipo e o número, como tipo 2.',
  ].join('\n');
}

/**
 * @example savedText({ id: 152, amount: '370.50' }, ['Bacon']) // 'Gasto #152 gravado: R$ 370,50. Estoque: Bacon.'
 */
export function savedText(
  expense: { id: number; amount: string },
  supplies: readonly string[],
): string {
  const names = [...new Set(supplies)].join(', ');
  const stock = names ? `Estoque: ${names}.` : 'Nada entrou no estoque.';
  return `Gasto #${expense.id} gravado: ${brl(expense.amount)}. ${stock}`;
}
