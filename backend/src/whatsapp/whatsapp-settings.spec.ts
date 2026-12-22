import { readWhatsappSettings } from './whatsapp-settings.js';

const COMPLETE = {
  WHATSAPP_ACCESS_TOKEN: 'segredo-x',
  WHATSAPP_APP_SECRET: 'segredo-app',
  WHATSAPP_VERIFY_TOKEN: 'segredo-verificacao',
  WHATSAPP_PHONE_NUMBER_ID: '100200',
  WHATSAPP_USERS: '5511900000001=dono, 5511900000002=socia',
};

const problemOf = (users: string) =>
  readWhatsappSettings({ ...COMPLETE, WHATSAPP_USERS: users });

describe('readWhatsappSettings', () => {
  it('completo: segredos e login por celular', () => {
    const { settings, problem } = readWhatsappSettings(COMPLETE);

    expect(problem).toBeNull();
    expect(settings).toMatchObject({
      accessToken: 'segredo-x',
      appSecret: 'segredo-app',
      verifyToken: 'segredo-verificacao',
      phoneNumberId: '100200',
    });
    expect([...(settings?.usernameByPhone ?? [])]).toEqual([
      ['5511900000001', 'dono'],
      ['5511900000002', 'socia'],
    ]);
  });

  it('sem nenhuma variável: desligado, sem reclamar', () => {
    const off = { settings: null, problem: null };

    expect(readWhatsappSettings({})).toEqual(off);
    // O compose passa as variáveis vazias quando faltam no .env.prod.
    expect(
      readWhatsappSettings({ WHATSAPP_ACCESS_TOKEN: '', WHATSAPP_USERS: ' ' }),
    ).toEqual(off);
  });

  it('só o token (o .env do dev): desligado e diz o que falta, sem o valor', () => {
    const result = readWhatsappSettings({ WHATSAPP_ACCESS_TOKEN: 'segredo-x' });

    expect(result.settings).toBeNull();
    expect(result.problem).toContain('WHATSAPP_APP_SECRET');
    expect(result.problem).not.toContain('segredo-x');
  });

  it.each([
    ['dono', '<telefone>=<login>'],
    ['5511900000001=', '<telefone>=<login>'],
    ['123=dono', '<telefone>=<login>'],
    [
      '5511900000001=a,5511900000002=b,5511900000003=c,5511900000004=d',
      'esperado de 1 a 3',
    ],
    ['5511980000001=a,551180000001=b', 'celular repetido'],
  ])('WHATSAPP_USERS "%s": desligado, sem repetir telefone', (users, hint) => {
    const { settings, problem } = problemOf(users);

    expect(settings).toBeNull();
    expect(problem).toContain(hint);
    expect(problem).not.toMatch(/\d{8}/);
  });
});
