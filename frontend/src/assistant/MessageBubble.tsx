import { Check, TriangleAlert } from 'lucide-react';
import type { AnswerCard } from '../api/assistant-card-types';
import { AnswerCardView } from './cards/AnswerCardView';
import type { OptionHandler } from './cards/card-props';
import type { ChatEntry, ChatStep, PendingAnswer } from './chat-state';
import { plainAnswer } from './plain-answer';
import { SourcesDisclosure } from './SourcesDisclosure';

interface AnswerBodyProps {
  text: string;
  cards: AnswerCard[];
  replaced: boolean;
  /** Sem clique (resposta ainda chegando, sem id): os botões dos cartões ficam desligados. */
  onOption?: OptionHandler;
  busy?: boolean;
}

const IGNORE_OPTION: OptionHandler = () => undefined;

function AnswerBody({
  text,
  cards,
  replaced,
  onOption,
  busy,
}: AnswerBodyProps) {
  return (
    <>
      {cards.map((card, index) => (
        <AnswerCardView
          key={`${card.kind}-${index}`}
          card={card}
          index={index}
          onOption={onOption ?? IGNORE_OPTION}
          busy={busy === true || !onOption}
        />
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
