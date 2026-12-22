import {
  OWNER_PHONE,
  PHONE_NUMBER_ID,
  SENT_AT,
  messagesEvent,
  textMessage,
  valueEvent,
} from '../webhook-payloads.fixture.js';
import { inboundEvents } from './inbound-message.js';

const read = (payload: unknown) => inboundEvents(payload, PHONE_NUMBER_ID);
const NOTHING = { messages: [], withoutPhone: 0, failedCodes: [] };

describe('inboundEvents', () => {
  it('texto: id, celular, hora e corpo', () => {
    expect(read(messagesEvent(textMessage('quanto vendi?'))).messages).toEqual([
      {
        metaId: 'wamid.UM',
        from: OWNER_PHONE,
        sentAt: SENT_AT,
        text: 'quanto vendi?',
      },
    ]);
  });

  it('duas mensagens saem na ordem', () => {
    const second = textMessage('e ontem?', { id: 'wamid.DOIS' });
    const { messages } = read(messagesEvent(textMessage('oi'), second));

    expect(messages.map((message) => message.text)).toEqual(['oi', 'e ontem?']);
  });

  it.each(['image', 'audio', 'sticker', 'text'])(
    'tipo %s sem texto vira mensagem sem texto',
    (type) => {
      const { messages } = read(
        messagesEvent(textMessage('', { type, text: undefined })),
      );

      expect(messages).toMatchObject([{ metaId: 'wamid.UM', text: null }]);
    },
  );

  it('reação e aviso do sistema são ignorados', () => {
    const reaction = textMessage('', { type: 'reaction' });
    const system = textMessage('', { type: 'system' });

    expect(read(messagesEvent(reaction, system))).toEqual(NOTHING);
  });

  it('sem celular só conta, e não derruba a mensagem seguinte', () => {
    const anonymous = textMessage('oi', { from: undefined });
    const events = read(messagesEvent(anonymous, textMessage('oi')));

    expect(events.withoutPhone).toBe(1);
    expect(events.messages).toHaveLength(1);
  });

  it('entregue e lida são ignoradas; falha traz só os códigos', () => {
    const statuses = [
      { id: 'wamid.A', status: 'delivered', recipient_id: OWNER_PHONE },
      { id: 'wamid.A', status: 'read', recipient_id: OWNER_PHONE },
      {
        id: 'wamid.B',
        status: 'failed',
        recipient_id: OWNER_PHONE,
        errors: [{ code: 131047, title: 'x' }],
      },
      { id: 'wamid.C', status: 'failed' },
    ];

    expect(read(valueEvent({ statuses }))).toEqual({
      ...NOTHING,
      failedCodes: [131047],
    });
  });

  it('outro número de destino é ignorado', () => {
    const other = valueEvent({ messages: [textMessage('oi')] }, '999');

    expect(read(other)).toEqual(NOTHING);
  });

  it.each([
    null,
    [],
    'x',
    { entry: 'x' },
    { entry: [{ changes: [{ value: null }] }] },
    messagesEvent(null, textMessage('oi', { id: undefined })),
    messagesEvent(textMessage('oi', { timestamp: 'ontem' })),
  ])('formato estranho não lança (%#)', (payload) => {
    expect(read(payload)).toEqual(NOTHING);
  });
});
