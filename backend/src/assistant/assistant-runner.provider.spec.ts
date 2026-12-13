import { createAssistantRunner } from './assistant-runner.provider.js';
import { readModelSettings } from './runtime/anthropic/model-registry.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';

describe('createAssistantRunner', () => {
  it('sem chave: nulo (assistente desligado)', () => {
    expect(createAssistantRunner(readModelSettings({}), fakeToolkit())).toBe(
      null,
    );
  });

  it('com chave: runner sobre o modelo da Anthropic configurado', () => {
    const settings = readModelSettings({
      ANTHROPIC_API_KEY: 'sk-teste',
      ASSISTANT_MODEL: 'claude-haiku-5-5',
    });

    const runner = createAssistantRunner(settings, fakeToolkit());

    expect(runner?.model.provider).toBe('anthropic');
    expect(runner?.model.model).toBe('claude-haiku-5-5');
  });
});
