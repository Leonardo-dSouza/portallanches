// 55 + DDD + 9 + número antigo de celular (que começava de 6 a 9). Fixo começa de 2 a 5 e nunca ganhou o nono dígito:
// tirar o 9 de qualquer número faria um fixo passar por celular autorizado.
const MOBILE_WITH_NINTH_DIGIT = /^(55\d{2})9([6-9]\d{7})$/;

/**
 * Chave de comparação do celular: só dígitos e sem o nono dígito, porque a Meta pode entregar o número brasileiro
 * sem ele. Só para comparar; a resposta vai para o número como ele chegou.
 *
 * @example phoneKey('+55 (11) 98000-0001') // '551180000001'
 */
export function phoneKey(phone: string): string {
  return phone.replace(/\D/g, '').replace(MOBILE_WITH_NINTH_DIGIT, '$1$2');
}
