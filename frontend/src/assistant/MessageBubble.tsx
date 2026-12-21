import { Check, TriangleAlert } from 'lucide-react';
import type { AnswerCard } from '../api/assistant-card-types';
import { AnswerCardView } from './cards/AnswerCardView';
import type { OptionHandler } from './cards/card-props';
import type { ChatEntry, ChatStep, PendingAnswer } from './chat-state';
import { plainAnswer } from './plain-answer';
import { SourcesDisclosure } from './SourcesDisclosure';
import { markUnverified } from './unverified-marks';
import type { CardClick } from './use-card-clicks';

/** O que a resposta gravada recebe da conversa: o clique, se há resposta correndo e hoje. */
export interface MessageActions {
  onOption: CardClick;
  busy: boolean;
  today: string;
}

interface AnswerBodyProps {
  text: string;
  cards: AnswerCard[];
  replaced: boolean;
  unverified: string[];
  onOption: OptionHandler;
  busy: boolean;
  today: string;
}

/** Resposta ainda chegando não tem id: os botões dos cartões ficam desligados e o clique não vai a lugar algum. */
const IGNORE_OPTION: OptionHandler = () => Promise.resolve(false);

function AnswerBody({
  text,
  cards,
  replaced,
  unverified,
  ...actions
}: AnswerBodyProps) {
  return (
    <>
      {cards.map((card, index) => (
        <AnswerCardView
          key={`${card.kind}-${index}`}
          card={card}
          index={index}
          {...actions}
        />
      ))}
      {text && (
        <p className="assistant-text">
          {replaced && (
            <TriangleAlert aria-hidden className="assistant-notice-icon" />
          )}
          {markUnverified(plainAnswer(text), unverified)}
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
 * @example <MessageBubble entry={entry} actions={{ onOption: click, busy: false, today: '2026-12-16' }} />
 */
export function MessageBubble({
  entry,
  actions,
}: {
  entry: ChatEntry;
  actions: MessageActions;
}) {
  if (entry.role === 'USER' || entry.id === null) {
    return <li className="assistant-question">{entry.content}</li>;
  }
  const messageId = entry.id;
  const onOption: OptionHandler = (cardIndex, option, periodo) =>
    actions.onOption(messageId, cardIndex, option, periodo);
  const replaced = entry.replaced ? ' assistant-answer-replaced' : '';
  return (
    <li className={`assistant-answer${replaced}`}>
      <AnswerBody
        text={entry.content}
        cards={entry.cards}
        replaced={entry.replaced}
        unverified={entry.unverified}
        onOption={onOption}
        busy={actions.busy}
        today={actions.today}
      />
      <SourcesDisclosure sources={entry.sources} />
    </li>
  );
}

/**
 * A resposta chegando (pergunta ou clique): as consultas já feitas, os cartões sem botões e o texto ao vivo.
 *
 * @example <PendingBubble pending={chat.pending} />
 */
export function PendingBubble({ pending }: { pending: PendingAnswer }) {
  return (
    <li className="assistant-answer" aria-busy="true">
      <StepList steps={pending.steps} />
      <AnswerBody
        {...pending}
        unverified={[]}
        onOption={IGNORE_OPTION}
        busy
        today=""
      />
      {!pending.text && (
        <p role="status" className="assistant-thinking">
          Consultando os números…
        </p>
      )}
    </li>
  );
}
