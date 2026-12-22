import { createHmac, timingSafeEqual } from 'node:crypto';

const PREFIX = 'sha256=';

/**
 * Compara dois segredos em tempo constante. O tamanho é conferido antes porque o `timingSafeEqual` lança com
 * tamanhos diferentes.
 *
 * @example secretsMatch(query['hub.verify_token'], settings.verifyToken) // true
 */
export function secretsMatch(received: unknown, expected: string): boolean {
  if (typeof received !== 'string') return false;
  const actual = Buffer.from(received);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

/**
 * Prova de que o evento veio da Meta: HMAC-SHA256 dos bytes exatos do corpo com o segredo do app, contra o cabeçalho
 * `X-Hub-Signature-256`.
 *
 * @example signatureMatches(rawBody, 'sha256=9f86…', settings.appSecret) // true
 */
export function signatureMatches(
  rawBody: Buffer,
  header: string | undefined,
  appSecret: string,
): boolean {
  const digest = createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return secretsMatch(header, PREFIX + digest);
}
