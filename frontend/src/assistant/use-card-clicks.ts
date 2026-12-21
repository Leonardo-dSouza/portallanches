import { useCallback, type Dispatch } from 'react';
import type { AnswerOption } from '../api/assistant-card-types';
import type { AssistantApi } from '../api/assistant-api';
import type { RefineBody } from '../api/assistant-types';
import { errorMessage } from '../api/error-message';
import type { PeriodInput } from './cards/card-props';
import type { ChatAction } from './chat-state';

/** Clique numa opção do cartão `cardIndex` da resposta `messageId`; verdadeiro quando deu certo. */
export type CardClick = (
  messageId: number,
  cardIndex: number,
  option: AnswerOption,
  periodo?: PeriodInput,
) => Promise<boolean>;

interface ClickDeps {
  api: AssistantApi;
  dispatch: Dispatch<ChatAction>;
}

interface Click {
  messageId: number;
  body: RefineBody;
}

const failed = (deps: ClickDeps, error: unknown): false => {
  deps.dispatch({ type: 'rejected', message: errorMessage(error) });
  return false;
};

/** "Lembrar que…": grava o apelido; a conversa não muda. */
async function rememberAlias(deps: ClickDeps, click: Click): Promise<boolean> {
  const { cardIndex, optionId } = click.body;
  try {
    await deps.api.rememberAlias({
      messageId: click.messageId,
      cardIndex,
      optionId,
    });
    return true;
  } catch (error) {
    return failed(deps, error);
  }
}

/** Refaz a consulta sem modelo; a resposta nova vai para o fim, a não ser que o dono já tenha trocado de conversa. */
async function refineCard(
  deps: ClickDeps,
  click: Click,
  signal: AbortSignal,
): Promise<boolean> {
  deps.dispatch({ type: 'clicked' });
  try {
    const message = await deps.api.refine(click.messageId, click.body);
    if (!signal.aborted) deps.dispatch({ type: 'appended', message });
    return true;
  } catch (error) {
    return signal.aborted ? false : failed(deps, error);
  }
}

function refineBody(
  cardIndex: number,
  option: AnswerOption,
  periodo?: PeriodInput,
): RefineBody {
  const body = { cardIndex, optionId: option.id };
  return periodo ? { ...body, periodo } : body;
}

/**
 * Cliques nos botões dos cartões: "Lembrar que…" grava o apelido; os outros refazem a consulta (refino).
 *
 * @example const click = useCardClicks(api, dispatch, nextSignal); await click(42, 0, novembro);
 */
export function useCardClicks(
  api: AssistantApi,
  dispatch: Dispatch<ChatAction>,
  nextSignal: () => AbortSignal,
): CardClick {
  return useCallback<CardClick>(
    (messageId, cardIndex, option, periodo) => {
      const click = { messageId, body: refineBody(cardIndex, option, periodo) };
      const deps = { api, dispatch };
      if (option.kind === 'remember_alias') return rememberAlias(deps, click);
      return refineCard(deps, click, nextSignal());
    },
    [api, dispatch, nextSignal],
  );
}
