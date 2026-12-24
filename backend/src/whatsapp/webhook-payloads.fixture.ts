// Eventos da Meta como ela manda (`entry[].changes[].value`), com números de mentira.
export const PHONE_NUMBER_ID = '100200';
export const OWNER_PHONE = '5511900000001';
/** 2026-12-22 15:00 em Brasília. */
export const SENT_AT = new Date('2026-12-22T18:00:00.000Z');

type MessageFields = Record<string, unknown>;

export const textMessage = (
  body: string,
  fields: MessageFields = {},
): MessageFields => ({
  id: 'wamid.UM',
  from: OWNER_PHONE,
  timestamp: String(SENT_AT.getTime() / 1000),
  type: 'text',
  text: { body },
  ...fields,
});

export const imageMessage = (fields: MessageFields = {}): MessageFields =>
  textMessage('', {
    type: 'image',
    text: undefined,
    image: {
      id: '100300',
      mime_type: 'image/jpeg',
      sha256: 'x',
      caption: 'oi',
    },
    ...fields,
  });

export const buttonMessage = (buttonId: string): MessageFields =>
  textMessage('', {
    type: 'interactive',
    text: undefined,
    interactive: {
      type: 'button_reply',
      button_reply: { id: buttonId, title: 'Confirmar' },
    },
  });

export const valueEvent = (
  value: Record<string, unknown>,
  phoneNumberId = PHONE_NUMBER_ID,
) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: '1',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { phone_number_id: phoneNumberId },
            ...value,
          },
        },
      ],
    },
  ],
});

export const messagesEvent = (...messages: unknown[]) =>
  valueEvent({ messages });
