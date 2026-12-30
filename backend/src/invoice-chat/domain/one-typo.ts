/**
 * O digitado é a palavra com no máximo uma letra trocada, faltando, sobrando ou invertida com a vizinha?
 *
 * @example isOneTypoAway('descknto', 'desconto') // true
 */
export function isOneTypoAway(typed: string, word: string): boolean {
  let same = 0;
  while (same < word.length && typed[same] === word[same]) same++;
  const got = typed.slice(same);
  const expected = word.slice(same);
  const swappedBack = `${got.charAt(1)}${got.charAt(0)}${got.slice(2)}`;
  return (
    got.slice(1) === expected.slice(1) ||
    got === expected.slice(1) ||
    got.slice(1) === expected ||
    swappedBack === expected
  );
}
