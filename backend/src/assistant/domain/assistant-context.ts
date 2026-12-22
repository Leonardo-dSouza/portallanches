import { weekdayOf } from '../../closing/business-date.js';
import type { ConversationChannel } from '../contracts/conversation.js';
import { weekdayName } from './weekdays.js';

const FULL_WEEKDAY = {
  domingo: 'domingo',
  segunda: 'segunda-feira',
  terca: 'terça-feira',
  quarta: 'quarta-feira',
  quinta: 'quinta-feira',
  sexta: 'sexta-feira',
  sabado: 'sábado',
} as const;

// Reclamação do dono no primeiro uso (2026-12-22): perguntou do iFood e recebeu também o faturamento.
const WHATSAPP_RULES = `Esta conversa é pelo WhatsApp, e estas regras valem acima das de Cartões:
- A tabela não aparece junto; o dono pede "Ver detalhes" se quiser. Não fale em tabela, cartão nem botões.
- Responda só o que o dono perguntou, com o número na frase. Não acrescente total geral, comparação, outro período, outro item nem conselho que ele não pediu. Perguntou do iFood: só o iFood.
- Sempre diga de que período é o número.
- Se ele pediu vários itens, escreva um por linha, "- Nome: valor", só com o dado pedido, sem repetir em frase. Mais de 10 itens: os 10 principais e quantos faltam.
- Se ele mandar só o nome de um produto ou insumo, sem dizer o que quer e sem a conversa deixar claro, não consulte: pergunte se quer ver estoque, vendas ou preço de compra.`;

/**
 * Contexto que muda por pergunta (fica fora do trecho em cache): o dia de negócio de hoje.
 *
 * @example assistantContext('2026-12-11') // 'Hoje é sexta-feira, 11/12/2026 (2026-12-11).'
 */
export function assistantContext(
  today: string,
  channel: ConversationChannel = 'TAB',
): string {
  const [year, month, day] = today.split('-');
  const weekday = FULL_WEEKDAY[weekdayName(weekdayOf(today))];
  const date = `Hoje é ${weekday}, ${day}/${month}/${year} (${today}).`;
  return channel === 'WHATSAPP' ? `${date}\n\n${WHATSAPP_RULES}` : date;
}
