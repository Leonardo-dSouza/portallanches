import { BadRequestException, HttpException } from '@nestjs/common';
import {
  changedChoices,
  checkedChoices,
  type DraftChoices,
  type DraftEdit,
  type EditContext,
  type NoteInChat,
} from './draft-choices.js';
import type { InvoiceCommand } from './invoice-command.js';
import { formatFor, type TypedLine } from './invoice-message.js';

const UNCHANGED = 'Nada mudou na nota.';
const TYPED_MAX = 60;

interface EditLine {
  text: string;
  command: DraftEdit;
}

const quoted = (text: string): string => `"${text.slice(0, TYPED_MAX)}"`;

const isEdit = (command: InvoiceCommand): command is DraftEdit =>
  ![
    'confirm',
    'cancel',
    'help',
    'listTypes',
    'listItems',
    'link',
    'incomplete',
  ].includes(command.kind);

/** Confirmar junto com correções gravaria um resumo que a pessoa ainda não viu. */
function editAt({ text, command }: TypedLine, index: number): EditLine {
  if (command && isEdit(command)) return { text, command };
  const line = index + 1;
  throw new BadRequestException(
    command && command.kind !== 'incomplete'
      ? `${UNCHANGED} A linha ${line}, ${quoted(text)}, vai sozinha, em outra mensagem.`
      : `${UNCHANGED} Não entendi a linha ${line}: ${quoted(text)}.\nFormato certo: ${formatFor(text)}.\nCorrija e mande todas as linhas de novo.`,
  );
}

/** O motivo da recusa, com a linha em que ela aconteceu. */
function atLine<T>({ text }: EditLine, index: number, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    throw new BadRequestException(
      `${UNCHANGED} Linha ${index + 1}, ${quoted(text)}: ${error.message}`,
    );
  }
}

/**
 * As escolhas depois de todas as linhas, ou 400 dizendo qual linha impediu: nenhuma vale sozinha. As regras da nota
 * valem para o resultado, e não para cada passo: trocar o desconto de um item pelo de outro não depende da ordem.
 *
 * @example applyLines(draft, [{ text: 'fora 4', command: { kind: 'outside', positions: [4] } }], context)
 */
export function applyLines(
  { invoice, choices }: NoteInChat,
  lines: readonly TypedLine[],
  context: EditContext,
): DraftChoices {
  const edits = lines.map(editAt);
  const steps: DraftChoices[] = [];
  edits.forEach((edit, index) => {
    const before = steps.at(-1) ?? choices;
    const change = () =>
      changedChoices({ invoice, choices: before }, edit.command, context);
    steps.push(atLine(edit, index, change));
  });
  const result = steps.at(-1) ?? choices;
  try {
    return checkedChoices(invoice, result);
  } catch (error) {
    steps.forEach((step, index) =>
      atLine(edits[index], index, () => checkedChoices(invoice, step)),
    );
    throw error;
  }
}
