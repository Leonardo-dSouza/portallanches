import {
  assistantStatusOf,
  DEFAULT_ASSISTANT_MODEL,
  readModelSettings,
} from './model-registry.js';

describe('readModelSettings', () => {
  it('sem ANTHROPIC_API_KEY: desligado, com o modelo padrão', () => {
    const settings = readModelSettings({});

    expect(settings).toEqual({
      enabled: false,
      model: DEFAULT_ASSISTANT_MODEL,
    });
  });

  it('chave só com espaços conta como sem chave', () => {
    const settings = readModelSettings({ ANTHROPIC_API_KEY: '   ' });

    expect(settings.enabled).toBe(false);
  });

  it('com chave: ligado, guarda a chave sem os espaços', () => {
    const settings = readModelSettings({ ANTHROPIC_API_KEY: ' sk-teste \n' });

    expect(settings).toEqual({
      enabled: true,
      model: DEFAULT_ASSISTANT_MODEL,
      apiKey: 'sk-teste',
    });
  });

  it('ASSISTANT_MODEL troca o modelo; vazio volta ao padrão', () => {
    const chosen = readModelSettings({ ASSISTANT_MODEL: 'claude-sonnet-5-5' });
    const blank = readModelSettings({ ASSISTANT_MODEL: ' ' });

    expect(chosen.model).toBe('claude-sonnet-5-5');
    expect(blank.model).toBe(DEFAULT_ASSISTANT_MODEL);
  });

  it('o padrão é o Haiku 5.5 (decisão de 11/12)', () => {
    expect(DEFAULT_ASSISTANT_MODEL).toBe('claude-haiku-5-5');
  });
});

describe('assistantStatusOf', () => {
  it('devolve só ligado e modelo: a chave nunca sai', () => {
    const settings = readModelSettings({ ANTHROPIC_API_KEY: 'sk-segredo' });

    const status = assistantStatusOf(settings);

    expect(status).toEqual({ enabled: true, model: DEFAULT_ASSISTANT_MODEL });
    expect(JSON.stringify(status)).not.toContain('sk-segredo');
  });
});
