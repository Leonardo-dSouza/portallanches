export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Contrato de acesso à API que o restante do app usa; a implementação HTTP é trocável (testes usam fakes). */
export interface ApiClient {
  request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
}

/** Erro de resposta da API; `message` já vem em português do backend. */
export class ApiError extends Error {
  readonly status: number;
  /** Código de máquina do corpo, quando há (ex.: `MANAGER_REQUIRED` pede a senha do admin). */
  readonly code: string | null;
  /** Corpo JSON completo da resposta de erro, quando há (ex.: `items` do 409 `STOCK_OUT`). */
  readonly details: unknown;

  constructor(
    status: number,
    message: string,
    code: string | null = null,
    details: unknown = undefined,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

function messageFrom(payload: unknown, status: number): string {
  const message = (payload as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) return message.join('; ');
  if (typeof message === 'string') return message;
  return `Falha na requisição (HTTP ${status})`;
}

function codeFrom(payload: unknown): string | null {
  const code = (payload as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  return text ? (JSON.parse(text) as unknown) : undefined;
}

/**
 * Converte uma resposta de erro em `ApiError`, com a mensagem e o código do corpo quando há.
 * Corpo que não é JSON (ex.: página 502 do nginx) fica com a mensagem padrão citando o status.
 *
 * @example if (!response.ok) throw await apiErrorFrom(response);
 */
export async function apiErrorFrom(response: Response): Promise<ApiError> {
  const payload = await readJson(response).catch(() => undefined);
  return new ApiError(
    response.status,
    messageFrom(payload, response.status),
    codeFrom(payload),
    payload,
  );
}

/**
 * Cliente HTTP sobre `fetch`: envia o token Bearer e converte respostas de erro em `ApiError`.
 *
 * @example const api = createHttpApiClient('/api', () => localStorage.getItem('token'));
 */
export function createHttpApiClient(
  baseUrl: string,
  getToken: () => string | null,
  fetchFn: FetchFn = (input, init) => fetch(input, init),
): ApiClient {
  return {
    async request<T>(
      method: HttpMethod,
      path: string,
      body?: unknown,
    ): Promise<T> {
      const token = getToken();
      const response = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!response.ok) throw await apiErrorFrom(response);
      return (await readJson(response)) as T;
    },
  };
}
