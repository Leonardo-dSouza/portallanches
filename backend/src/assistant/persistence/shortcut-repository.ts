export const SHORTCUT_REPOSITORY = Symbol('SHORTCUT_REPOSITORY');

/** Pergunta salva: a ferramenta e a entrada com período relativo (roda sem modelo). */
export type StoredShortcut = {
  id: number;
  label: string;
  tool: string;
  input: unknown;
  createdAt: Date;
};

export type NewShortcut = Pick<StoredShortcut, 'label' | 'tool' | 'input'>;

/** `assistant_shortcuts`. Toda operação leva o dono: atalho de outro usuário some como inexistente. */
export interface ShortcutRepository {
  /** Mais antigo primeiro (a ordem em que o dono fixou). */
  list(userId: number): Promise<StoredShortcut[]>;
  create(userId: number, shortcut: NewShortcut): Promise<StoredShortcut>;
  rename(userId: number, id: number, label: string): Promise<boolean>;
  remove(userId: number, id: number): Promise<boolean>;
  find(userId: number, id: number): Promise<StoredShortcut | null>;
}
