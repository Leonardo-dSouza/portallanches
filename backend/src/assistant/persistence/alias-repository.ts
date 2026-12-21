import type { ItemKind } from '../contracts/answer-parts.js';

export const ALIAS_REPOSITORY = Symbol('ALIAS_REPOSITORY');

/** Apelido gravado (`assistant_item_aliases`). */
export type StoredAlias = {
  id: number;
  kind: ItemKind;
  /** Busca normalizada por `normalizeSearch`. */
  alias: string;
  itemIds: number[];
  createdBy: number;
  createdAt: Date;
};

export type NewAlias = Pick<
  StoredAlias,
  'kind' | 'alias' | 'itemIds' | 'createdBy'
>;

/** Apelidos ensinados pelo dono; valem para todos os admins (a loja tem um catálogo só). */
export interface AliasRepository {
  list(kind: ItemKind): Promise<StoredAlias[]>;
  /** O mesmo `kind` + `alias` troca os itens (o dono ensinou de novo). */
  save(alias: NewAlias): Promise<StoredAlias>;
  /** `false` quando não existe. */
  remove(id: number): Promise<boolean>;
}
