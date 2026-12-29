import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { isAccountProblem } from '../domain/account-problem.js';
import {
  SendFailure,
  type MessageButton,
  type MessageList,
  type MessageSender,
} from '../message-sender.js';
import { WHATSAPP_LOG, errorName, type WhatsappLog } from '../whatsapp-log.js';
import {
  WHATSAPP_SETTINGS,
  type WhatsappSettings,
} from '../whatsapp-settings.js';
import { GRAPH_URL } from './graph-url.js';
import { assertListFits } from './list-limits.js';

export type MetaFetchInit = {
  method: 'POST';
  headers: Record<string, string>;
  body: string;
  /** O token só vai ao host fixo da Meta. */
  redirect: 'error';
  signal: AbortSignal;
};

/** O pedaço da resposta do `fetch` que o envio usa. */
export type MetaResponse = {
  ok: boolean;
  status: number;
  text(): Promise<string>;
};

export type MetaFetch = (
  url: string,
  init: MetaFetchInit,
) => Promise<MetaResponse>;

export const META_FETCH = Symbol('META_FETCH');

const TIMEOUT_MS = 10_000;
const INVALID_TOKEN = 190;
// Ritmo da API (130429), serviço da Meta fora (131016) e ritmo com o mesmo celular (131056).
const TEMPORARY_CODES = new Set([130429, 131016, 131056]);
// Conexão que nem abriu: a Meta não recebeu nada, repetir não duplica.
const NEVER_CONNECTED = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

const metaErrorSchema = z.object({ error: z.object({ code: z.number() }) });
const networkCauseSchema = z.object({ cause: z.object({ code: z.string() }) });

function metaCodeOf(body: string): number | null {
  try {
    const parsed = metaErrorSchema.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data.error.code : null;
  } catch {
    return null;
  }
}

/** Sem resposta: só repete quando a conexão nem abriu. Tempo esgotado ou queda no meio podem ter entregado. */
function networkFailure(error: unknown): SendFailure {
  const parsed = networkCauseSchema.safeParse(error);
  const code = parsed.success ? parsed.data.cause.code : errorName(error);
  const neverConnected = NEVER_CONNECTED.has(code);
  const cause = neverConnected ? 'temporary' : 'final';
  return new SendFailure(cause, code, neverConnected);
}

/** Um 502 ou 504 sem erro da Meta não prova recusa: a mensagem pode ter saído. */
function refusalOf(status: number, metaCode: number | null): SendFailure {
  const code = metaCode === null ? `http_${status}` : `meta_${metaCode}`;
  if (status === 401 || metaCode === INVALID_TOKEN) {
    return new SendFailure('token', code, true);
  }
  if (metaCode === null) return new SendFailure('final', code, false);
  const cause = TEMPORARY_CODES.has(metaCode) ? 'temporary' : 'final';
  return new SendFailure(cause, code, true);
}

/** Envio pela API do WhatsApp da Meta (Graph API). */
@Injectable()
export class MetaMessageSender implements MessageSender {
  constructor(
    @Inject(WHATSAPP_SETTINGS)
    private readonly settings: WhatsappSettings | null,
    @Inject(META_FETCH) private readonly fetchMeta: MetaFetch,
    @Inject(WHATSAPP_LOG) private readonly log: WhatsappLog,
  ) {}

  sendText(to: string, body: string): Promise<void> {
    return this.post({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: false, body },
    });
  }

  sendButtons(
    to: string,
    body: string,
    buttons: MessageButton[],
  ): Promise<void> {
    const replies = buttons.map((reply) => ({ type: 'reply', reply }));
    return this.post({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: body },
        action: { buttons: replies },
      },
    });
  }

  async sendList(to: string, body: string, list: MessageList): Promise<void> {
    assertListFits(list);
    return this.post({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: { type: 'list', body: { text: body }, action: list },
    });
  }

  showTyping(metaId: string): Promise<void> {
    return this.post({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: metaId,
      typing_indicator: { type: 'text' },
    });
  }

  private async post(payload: Record<string, unknown>): Promise<void> {
    const response = await this.request(JSON.stringify(payload));
    if (response.ok) return;
    const metaCode = metaCodeOf(await response.text().catch(() => ''));
    if (metaCode !== null && isAccountProblem(metaCode)) {
      this.log({ event: 'whatsapp_account_problem', code: metaCode });
    }
    throw refusalOf(response.status, metaCode);
  }

  private async request(body: string): Promise<MetaResponse> {
    if (!this.settings) throw new SendFailure('final', 'disabled', true);
    const { accessToken, phoneNumberId } = this.settings;
    try {
      return await this.fetchMeta(`${GRAPH_URL}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw networkFailure(error);
    }
  }
}
