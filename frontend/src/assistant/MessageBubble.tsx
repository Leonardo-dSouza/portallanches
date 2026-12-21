import { Check, TriangleAlert } from 'lucide-react';
import type { AnswerCard } from '../api/assistant-card-types';
import type { ChatEntry, ChatStep, PendingAnswer } from './chat-state';
import { ForecastCard } from './ForecastCard';
import { plainAnswer } from './plain-answer';
import { SourcesDisclosure } from './SourcesDisclosure';

interface AnswerBodyProps {
  text: string;
  cards: AnswerCard[];
  replaced: boolean;
}

/** Por ora só o cartão de "quanto pedir" tem desenho; os outros cartões chegam na Tarefa 18. */
const forecastsOf = (cards: AnswerCard[]) =>
  cards.flatMap((card) => (card.kind === 'forecast' ? card.rows : []));

function AnswerBody({ text, cards, replaced }: AnswerBodyProps) {
  return (
    <>
      {forecastsOf(cards).map((forecast) => (
        <ForecastCard key={forecast.supplyId} forecast={forecast} />
      ))}
      {text && (
        <p className="assistant-text">
          {replaced && (
            <TriangleAlert aria-hidden className="assistant-notice-icon" />
          )}
          {plainAnswer(text)}
        </p>
      )}
    </>
  );
}

function StepList({ steps }: { steps: ChatStep[] }) {
  if (steps.length === 0) return null;
  return (
    <ul className="assistant-steps" aria-label="Consultas feitas">
      {steps.map((step, index) => (
        <li key={`${step.tool}-${index}`}>
          <Check aria-hidden />
          {step.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Uma mensagem gravada: a pergunta do dono à direita, a resposta com cartões e "De onde veio" à esquerda.
 *
 * @example <MessageBubble entry={entry} />
 */
export function MessageBubble({ entry }: { entry: ChatEntry }) {
  if (entry.role === 'USER') {
    return <li className="assistant-question">{entry.content}</li>;
  }
  const replaced = entry.replaced ? ' assistant-answer-replaced' : '';
  return (
    <li className={`assistant-answer${replaced}`}>
      <AnswerBody
        text={entry.content}
        cards={entry.cards}
        replaced={entry.replaced}
      />
      <SourcesDisclosure sources={entry.sources} />
    </li>
  );
}

/**
 * A resposta chegando: as consultas já feitas, os cartões e o texto ao vivo.
 *
 * @example <PendingBubble pending={chat.pending} />
 */
export function PendingBubble({ pending }: { pending: PendingAnswer }) {
  return (
    <li className="assistant-answer" aria-busy="true">
      <StepList steps={pending.steps} />
      <AnswerBody {...pending} />
      {!pending.text && (
        <p role="status" className="assistant-thinking">
          Consultando os números…
        </p>
      )}
    </li>
  );
}
