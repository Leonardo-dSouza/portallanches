// Marca no texto da resposta os valores que o backend não achou nas consultas ("⚠ não conferido").
import type { ReactNode } from 'react';

export const UNVERIFIED_TITLE =
  'Valor calculado pelo assistente, não conferido com os números do sistema';

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O valor inteiro: "40" não marca dentro de "140" nem de "40,5". O mais longo vem antes. */
function valuePattern(values: string[]): RegExp {
  const alternatives = [...values]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|');
  return new RegExp(`(?<![\\d.,])(${alternatives})(?![\\d]|[.,]\\d)`, 'g');
}

/**
 * Texto com cada valor não conferido dentro de um `<mark>` com o aviso; sem valores, o texto como veio.
 *
 * @example markUnverified('Total R$ 7.183,50.', ['R$ 7.183,50']) // ['Total ', <mark>⚠ R$ 7.183,50</mark>, '.']
 */
export function markUnverified(text: string, values: string[]): ReactNode[] {
  const wanted = values.filter((value) => value.length > 0);
  if (wanted.length === 0) return [text];
  return text.split(valuePattern(wanted)).map((part, index) =>
    index % 2 === 1 ? (
      <mark key={index} className="unverified" title={UNVERIFIED_TITLE}>
        ⚠ {part}
      </mark>
    ) : (
      part
    ),
  );
}
