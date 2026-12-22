import { phoneKey } from './domain/phone.js';

/** Nulo quando faltam variáveis: o bot está desligado e o resto do sistema segue igual. */
export const WHATSAPP_SETTINGS = Symbol('WHATSAPP_SETTINGS');

/** O que está errado nas variáveis, para o log da subida; nulo quando está tudo certo ou tudo vazio. */
export const WHATSAPP_PROBLEM = Symbol('WHATSAPP_PROBLEM');

export type WhatsappSettings = {
  accessToken: string;
  appSecret: string;
  verifyToken: string;
  phoneNumberId: string;
  /** Login do sistema por celular (chave = `phoneKey`). */
  usernameByPhone: ReadonlyMap<string, string>;
};

/** `problem` diz o que está errado, sem repetir segredo nem telefone (vai para o log). */
export type WhatsappSettingsResult = {
  settings: WhatsappSettings | null;
  problem: string | null;
};

const MAX_PHONES = 3;
const REQUIRED = [
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_USERS',
] as const;

type RequiredName = (typeof REQUIRED)[number];
type PhoneUsers = { users: Map<string, string>; problem: string | null };

const off = (problem: string | null): WhatsappSettingsResult => ({
  settings: null,
  problem,
});

const invalidUsers = (problem: string): PhoneUsers => ({
  users: new Map(),
  problem: `WHATSAPP_USERS: ${problem}`,
});

function parsePhoneUsers(raw: string): PhoneUsers {
  const pairs = raw.split(',').map((pair) => pair.trim());
  if (pairs.length > MAX_PHONES) {
    return invalidUsers(
      `recebido ${pairs.length} celulares, esperado de 1 a ${MAX_PHONES}`,
    );
  }
  const users = new Map<string, string>();
  for (const [index, pair] of pairs.entries()) {
    const match = /^\+?(\d{10,15})\s*=\s*(\S+)$/.exec(pair);
    if (!match) {
      return invalidUsers(
        `item ${index + 1} inválido, esperado <telefone>=<login>`,
      );
    }
    users.set(phoneKey(match[1]), match[2]);
  }
  if (users.size < pairs.length) {
    return invalidUsers('celular repetido, esperado um login por celular');
  }
  return { users, problem: null };
}

/**
 * Configuração do bot a partir do ambiente. Nunca lança: variável faltando ou errada desliga só o bot.
 *
 * @example readWhatsappSettings(process.env).settings?.usernameByPhone.get(phoneKey('5511980000001')) // 'dono'
 */
export function readWhatsappSettings(
  env: NodeJS.ProcessEnv,
): WhatsappSettingsResult {
  const valueOf = (name: RequiredName) => env[name]?.trim() ?? '';
  const missing = REQUIRED.filter((name) => valueOf(name) === '');
  if (missing.length === REQUIRED.length) return off(null);
  if (missing.length > 0) return off(`faltam ${missing.join(', ')}`);
  const { users, problem } = parsePhoneUsers(valueOf('WHATSAPP_USERS'));
  if (problem) return off(problem);
  const settings: WhatsappSettings = {
    accessToken: valueOf('WHATSAPP_ACCESS_TOKEN'),
    appSecret: valueOf('WHATSAPP_APP_SECRET'),
    verifyToken: valueOf('WHATSAPP_VERIFY_TOKEN'),
    phoneNumberId: valueOf('WHATSAPP_PHONE_NUMBER_ID'),
    usernameByPhone: users,
  };
  return { settings, problem: null };
}
