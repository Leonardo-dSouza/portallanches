import { createHmac } from 'node:crypto';
import { secretsMatch, signatureMatches } from './signature.js';

const BODY = Buffer.from('{"entry": []}');
const SECRET = 'segredo-app';
const signed = (body: Buffer, secret = SECRET) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

describe('signatureMatches', () => {
  it('aceita o corpo exato assinado com o segredo do app', () => {
    expect(signatureMatches(BODY, signed(BODY), SECRET)).toBe(true);
  });

  it('recusa um byte a mais, outro segredo, cabeçalho ausente, curto ou sem prefixo', () => {
    const tampered = Buffer.concat([BODY, Buffer.from(' ')]);

    expect(signatureMatches(tampered, signed(BODY), SECRET)).toBe(false);
    expect(signatureMatches(BODY, signed(BODY, 'outro'), SECRET)).toBe(false);
    expect(signatureMatches(BODY, undefined, SECRET)).toBe(false);
    expect(signatureMatches(BODY, 'sha256=curta', SECRET)).toBe(false);
    expect(signatureMatches(BODY, signed(BODY).slice(7), SECRET)).toBe(false);
  });
});

describe('secretsMatch', () => {
  it('só o texto igual passa', () => {
    expect(secretsMatch('abc', 'abc')).toBe(true);
    expect(secretsMatch('abd', 'abc')).toBe(false);
    expect(secretsMatch('abcd', 'abc')).toBe(false);
    expect(secretsMatch(undefined, 'abc')).toBe(false);
    expect(secretsMatch(['abc'], 'abc')).toBe(false);
  });
});
