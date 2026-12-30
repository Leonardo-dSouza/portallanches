/** Palavra de pergunta, mesmo sem o "?", que quase ninguém escreve no celular. */
export const QUESTION =
  /\?|(?<!\p{L})(?:quanto|quantos|quanta|quantas|qual|quais)(?!\p{L})/iu;
