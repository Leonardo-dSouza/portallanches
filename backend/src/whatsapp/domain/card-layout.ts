// Tabela do cartão no formato do WhatsApp: tela estreita e só *negrito* de recurso. O texto da aba fica como está.
import { CARD_SEPARATOR } from '../../assistant/assistant.api.js';

/** Até aqui a linha cabe em uma ou duas linhas do celular; com mais partes ela vira um bloco. */
const PARTS_PER_LINE = 3;

/** Asterisco que veio no nome fecharia o negrito antes da hora. */
const bold = (text: string): string => `*${text.replaceAll('*', '').trim()}*`;

function rowLines(row: string): string[] {
  const [name, ...values] = row.split(CARD_SEPARATOR);
  if (values.length === 0) return [row];
  if (values.length < PARTS_PER_LINE) {
    return [`• ${bold(`${name}:`)} ${values.join(' · ')}`];
  }
  return ['', bold(name), ...values, ''];
}

/**
 * Cartão pronto para ler no celular: título em negrito, um item por linha e bloco para o item com muitos dados.
 *
 * @example phoneCard('Estoque\nCoca-Cola 2L — 5 un') // '*Estoque*\n\n• *Coca-Cola 2L:* 5 un'
 */
export function phoneCard(cardText: string): string {
  const [title, ...rows] = cardText.split('\n');
  return [bold(title), '', ...rows.flatMap(rowLines)]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
