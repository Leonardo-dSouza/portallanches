/**
 * Entrada que a ferramenta recusa (insumo que não existe, período invertido). A mensagem volta ao modelo
 * para ele corrigir a chamada; qualquer outro erro vira um aviso genérico.
 *
 * @example throw new ToolInputError('Insumo 99 não existe: esperado um insumoId devolvido por uma ferramenta de insumo')
 */
export class ToolInputError extends Error {
  override readonly name = 'ToolInputError';
}
