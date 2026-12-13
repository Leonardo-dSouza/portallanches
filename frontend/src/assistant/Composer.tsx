import { Send } from 'lucide-react';
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';

/** O mesmo limite do backend (`QUESTION_MAX_LENGTH`). */
export const QUESTION_MAX_LENGTH = 1000;

interface ComposerProps {
  busy: boolean;
  /** Falso quando a pergunta foi recusada: o texto volta para o campo. */
  onAsk(text: string): Promise<boolean>;
}

function useQuestionDraft({ busy, onAsk }: ComposerProps) {
  const [text, setText] = useState('');
  const question = text.trim();
  const canSend = question.length > 0 && !busy;
  const submit = async () => {
    if (!canSend) return;
    setText('');
    const accepted = await onAsk(question);
    if (!accepted) setText((current) => current || question);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };
  return { text, setText, canSend, submit, onSubmit };
}

/** Enter envia; Shift+Enter (e a composição de acentos) só escreve. */
function sendOnEnter(
  event: KeyboardEvent<HTMLTextAreaElement>,
  submit: () => void,
) {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
    return;
  event.preventDefault();
  submit();
}

interface QuestionFieldProps {
  text: string;
  onChange(text: string): void;
  onEnter(): void;
}

function QuestionField({ text, onChange, onEnter }: QuestionFieldProps) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">
        Sua pergunta
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={QUESTION_MAX_LENGTH}
        value={text}
        placeholder="Pergunte sobre vendas, estoque, custos…"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => sendOnEnter(event, onEnter)}
      />
    </>
  );
}

/**
 * Campo da pergunta: Enter envia, Shift+Enter quebra a linha. Enquanto a resposta chega, só o envio trava.
 *
 * @example <Composer busy={chat.pending !== null} onAsk={ask} />
 */
export function Composer(props: ComposerProps) {
  const draft = useQuestionDraft(props);
  return (
    <form className="assistant-composer" onSubmit={draft.onSubmit}>
      <QuestionField
        text={draft.text}
        onChange={draft.setText}
        onEnter={() => void draft.submit()}
      />
      <button type="submit" className="button" disabled={!draft.canSend}>
        <Send aria-hidden />
        Perguntar
      </button>
    </form>
  );
}
