import type { MessageList } from '../message-sender.js';

const MAX_ROWS = 10;
const MAX_BUTTON = 20;
const MAX_TITLE = 24;
const MAX_DESCRIPTION = 72;

function assertLength(field: string, text: string, max: number): void {
  if (text.length <= max) return;
  throw new Error(
    `Lista do WhatsApp com ${field} de ${text.length} caracteres: esperado até ${max}`,
  );
}

/**
 * Confere os limites da Meta antes de enviar: fora deles ela recusa a mensagem inteira.
 *
 * @example assertListFits({ button: 'Escolher', sections: [{ rows: [{ id: 'a', title: 'Gás' }] }] })
 */
export function assertListFits({ button, sections }: MessageList): void {
  assertLength('botão', button, MAX_BUTTON);
  const rows = sections.flatMap((section) => section.rows);
  if (rows.length === 0 || rows.length > MAX_ROWS)
    throw new Error(
      `Lista do WhatsApp com ${rows.length} linhas: esperado de 1 a ${MAX_ROWS}`,
    );
  for (const { title, description = '' } of rows) {
    assertLength('título de linha', title, MAX_TITLE);
    assertLength('descrição de linha', description, MAX_DESCRIPTION);
  }
  for (const { title = '' } of sections)
    assertLength('título de seção', title, MAX_TITLE);
}
