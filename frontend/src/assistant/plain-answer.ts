// O assistente responde em texto simples (instrução do backend), mas o modelo às vezes ainda marca negrito
// (avaliação de 12/12: "o pior é o **X Burguer**"). A aba mostra texto puro, então os marcadores somem aqui.
const BOLD_PAIR = /(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g;

/**
 * Tira os pares de negrito em Markdown (`**x**`, `__x__`) do texto da resposta; o resto fica igual,
 * inclusive um `**` ainda sem par enquanto o texto chega.
 *
 * @example plainAnswer('O pior é o **X Burguer**.') // 'O pior é o X Burguer.'
 */
export function plainAnswer(text: string): string {
  return text.replace(BOLD_PAIR, '$2');
}
