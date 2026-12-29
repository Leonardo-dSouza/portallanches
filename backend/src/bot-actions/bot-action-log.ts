export const BOT_ACTION_LOG = Symbol('BOT_ACTION_LOG');

/** O que a pessoa estava fazendo. O filtro do monitoramento só deixa sair os nomes destas listas. */
export type BotActionName = 'expense' | 'menu' | 'help';
/** `confirm`: a gravação, pelo botão ou escrita. */
export type BotActionStep = 'text' | 'button' | 'confirm';

/** Uma linha por evento. Nunca o texto, o valor, o lugar nem o celular. */
export type BotActionLogEntry =
  | {
      event: 'bot_action_answered';
      action: BotActionName;
      step: BotActionStep;
      userId: number;
      ms: number;
    }
  | {
      event: 'bot_action_failed';
      action: BotActionName;
      step: BotActionStep;
      userId: number;
      error: string;
    };

export type BotActionLog = (entry: BotActionLogEntry) => void;

/**
 * JSON numa linha do log do contêiner.
 *
 * @example jsonBotActionLog({ event: 'bot_action_answered', action: 'menu', step: 'text', userId: 1, ms: 3 })
 */
export const jsonBotActionLog: BotActionLog = (entry) =>
  console.info(JSON.stringify({ ...entry, at: new Date().toISOString() }));
