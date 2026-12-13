import type { Provider } from '@nestjs/common';
import { ASSISTANT_RUNNER } from './ask-assistant.service.js';
import { createAnthropicModel } from './runtime/anthropic/anthropic-model.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  type AssistantModelSettings,
} from './runtime/anthropic/model-registry.js';
import { AssistantRunner } from './runtime/assistant-runner.js';
import { AssistantToolkit } from './toolkit/assistant-toolkit.js';

/**
 * Runner sobre o Haiku com as 11 ferramentas, ou nulo sem chave (o serviço responde 503 desligado).
 *
 * @example createAssistantRunner(readModelSettings(process.env), toolkit) // AssistantRunner | null
 */
export function createAssistantRunner(
  settings: AssistantModelSettings,
  toolkit: AssistantToolkit,
): AssistantRunner | null {
  const model = createAnthropicModel(settings);
  return model ? new AssistantRunner(model, toolkit) : null;
}

export const ASSISTANT_RUNNER_PROVIDER: Provider = {
  provide: ASSISTANT_RUNNER,
  inject: [ASSISTANT_MODEL_SETTINGS, AssistantToolkit],
  useFactory: createAssistantRunner,
};
