const YES =
  /^(?:sim|pode|isso|ok)(?:[\s,.!]+(?:sim|pode|isso|ok|mesmo|a[ií]|gravar|adicionar|no|estoque|e|por|favor))*[\s.!]*$/iu;
const NO =
  /^n[aã]o(?:[\s,.!]+(?:n[aã]o|pode|est[aá]|t[aá]|errado|ainda|grava|obrigad[oa]))*[\s.!]*$/iu;

/**
 * "sim" ou "não" e mais nada; uma frase maior é outra coisa e não confirma.
 *
 * @example yesOrNo('Pode sim!') // 'yes'
 * @example yesOrNo('sim, quanto vendi?') // null
 */
export function yesOrNo(text: string): 'yes' | 'no' | null {
  const typed = text.trim();
  if (YES.test(typed)) return 'yes';
  return NO.test(typed) ? 'no' : null;
}
