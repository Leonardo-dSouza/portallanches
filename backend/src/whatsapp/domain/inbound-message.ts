import { z } from 'zod';

/** Mensagem de alguém para o bot: texto, foto, ou toque num botão ou linha de lista. Tudo nulo: áudio ou outro tipo que ele não lê. */
export type InboundMessage = {
  metaId: string;
  from: string;
  sentAt: Date;
  text: string | null;
  imageId: string | null;
  /** Do botão ou da linha da lista: os dois são a escolha de uma opção que o bot mandou. */
  buttonId: string | null;
};

export type InboundEvents = {
  messages: InboundMessage[];
  /** A Meta pode omitir o celular de quem usa nome de usuário: sem ele não dá para saber quem é. */
  withoutPhone: number;
  /** Códigos de entrega que falhou depois de aceita (cota do mês, conta restrita). */
  failedCodes: number[];
};

// Só o que o bot usa; o resto do evento da Meta muda sem aviso e não pode derrubar a leitura.
const envelopeSchema = z.object({
  entry: z.array(
    z.object({ changes: z.array(z.object({ value: z.unknown() })) }),
  ),
});
const valueSchema = z.object({
  metadata: z.object({ phone_number_id: z.string() }),
  messages: z.array(z.unknown()).default([]),
  statuses: z.array(z.unknown()).default([]),
});
const messageSchema = z.object({
  id: z.string().min(1),
  from: z.string().regex(/^\d+$/).optional(),
  timestamp: z.string().regex(/^\d{1,12}$/),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  // `catch`: fora do formato, a mensagem ainda é respondida, dizendo o que o bot lê.
  image: z
    .object({ id: z.string().regex(/^[\w-]+$/) })
    .optional()
    .catch(undefined),
  interactive: z
    .object({
      button_reply: z.object({ id: z.string() }).optional(),
      list_reply: z.object({ id: z.string() }).optional(),
    })
    .optional()
    .catch(undefined),
});
const failedStatusSchema = z.object({
  status: z.literal('failed'),
  errors: z.array(z.object({ code: z.number() })),
});

type RawMessage = z.infer<typeof messageSchema>;

const IGNORED_TYPES = new Set(['reaction', 'system']);

/** Cada item é lido sozinho: um fora do formato some sem levar os outros. */
function parsedItems<T>(items: unknown[], schema: z.ZodType<T>): T[] {
  return items.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

const pressedIdOf = (interactive: RawMessage['interactive']): string | null =>
  interactive?.button_reply?.id ?? interactive?.list_reply?.id ?? null;

function contentOf({
  type,
  text,
  image,
  interactive,
}: RawMessage): Pick<InboundMessage, 'text' | 'imageId' | 'buttonId'> {
  return {
    text: type === 'text' ? (text?.body ?? null) : null,
    imageId: type === 'image' ? (image?.id ?? null) : null,
    buttonId: type === 'interactive' ? pressedIdOf(interactive) : null,
  };
}

function toMessage(raw: RawMessage): InboundMessage[] {
  if (raw.from === undefined) return [];
  return [
    {
      metaId: raw.id,
      from: raw.from,
      sentAt: new Date(Number(raw.timestamp) * 1000),
      ...contentOf(raw),
    },
  ];
}

/** Os `value` do evento que são do nosso número; os de outro número da conta ficam de fora. */
function ownValues(payload: unknown, phoneNumberId: string) {
  const envelope = envelopeSchema.safeParse(payload);
  if (!envelope.success) return [];
  const values = envelope.data.entry.flatMap((entry) =>
    entry.changes.map((change) => change.value),
  );
  return parsedItems(values, valueSchema).filter(
    (value) => value.metadata.phone_number_id === phoneNumberId,
  );
}

/**
 * Lê um evento da Meta: mensagens na ordem e entregas que falharam. Reação, aviso do sistema e confirmação de
 * entrega ou leitura são ignorados. Nunca lança: formato estranho é evento vazio.
 *
 * @example inboundEvents(payload, '100200').messages[0].text // 'quanto vendi essa semana?'
 */
export function inboundEvents(
  payload: unknown,
  phoneNumberId: string,
): InboundEvents {
  const values = ownValues(payload, phoneNumberId);
  const raw = parsedItems(
    values.flatMap((value) => value.messages),
    messageSchema,
  ).filter((message) => !IGNORED_TYPES.has(message.type));
  const failed = parsedItems(
    values.flatMap((value) => value.statuses),
    failedStatusSchema,
  );
  return {
    messages: raw.flatMap(toMessage),
    withoutPhone: raw.filter((message) => message.from === undefined).length,
    failedCodes: failed.flatMap((status) => status.errors.map((e) => e.code)),
  };
}
