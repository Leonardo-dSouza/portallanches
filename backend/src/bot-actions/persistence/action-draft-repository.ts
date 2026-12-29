import type { Prisma } from '../../generated/prisma/client.js';
import type {
  ActionDraft,
  ExpenseDetails,
  StoredDraft,
} from '../domain/expense-draft.js';

export const ACTION_DRAFTS = Symbol('ACTION_DRAFTS');

/**
 * O rascunho não está mais aberto na versão do botão: outro toque chegou antes. Lançado dentro da transação do
 * gasto, desfaz tudo o que ela gravou.
 */
export class DraftTaken extends Error {
  override readonly name = 'DraftTaken';

  constructor({ id, version }: ActionDraft) {
    super(
      `Rascunho ${id} já encerrado ou mudado: recebida a versão ${version}, esperada a atual e aberta`,
    );
  }
}

export interface ActionDraftRepository {
  add(userId: number, details: ExpenseDetails): Promise<ActionDraft>;
  /** Em qualquer estado, mas só do próprio usuário. */
  find(userId: number, id: number): Promise<StoredDraft | null>;
  /** Do mais antigo para o mais novo. */
  listOpen(userId: number): Promise<ActionDraft[]>;
  /** Grava e sobe a versão; `DraftTaken` se mudou desde que foi lido. */
  save(draft: ActionDraft, details: ExpenseDetails): Promise<ActionDraft>;
  /**
   * Muda só o que o bot espera, sem subir a versão: os botões que a pessoa está vendo continuam valendo. Não faz
   * nada se o rascunho mudou ou acabou.
   */
  wait(draft: ActionDraft, asked: ExpenseDetails['asked']): Promise<void>;
  /** Encerra na transação de quem grava o lançamento; `DraftTaken` se não estiver aberto nessa versão. */
  finishIn(
    tx: Prisma.TransactionClient,
    draft: ActionDraft,
    resultText: string,
  ): Promise<void>;
  /** Falso: já não estava aberto nessa versão. */
  cancel(draft: ActionDraft): Promise<boolean>;
  /** Apaga os abertos parados antes de `idle` e os encerrados antes de `closed`. */
  purge(before: { idle: Date; closed: Date }): Promise<void>;
}
