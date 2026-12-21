import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { answerNotFound, refineRejection } from './assistant-errors.js';
import type {
  AnswerOption,
  ItemKind,
  ItemRef,
} from './contracts/answer-parts.js';
import { normalizeSearch } from './domain/item-search.js';
import {
  ALIAS_REPOSITORY,
  type AliasRepository,
  type StoredAlias,
} from './persistence/alias-repository.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';
import { PrismaProductLinesSource } from './persistence/prisma-product-lines.source.js';
import { PrismaSupplyCatalogSource } from './persistence/prisma-supply-catalog.source.js';
import { recordedOption } from './recorded-option.js';
import { parseAliasBody } from './refine-input.js';
import type { CatalogReader, SupplyCatalogReader } from './tools/tool-reads.js';

/** Apelido na lista "Apelidos": os itens válidos (ativos e no cadastro) que ele aponta. */
export type AliasView = {
  id: number;
  kind: ItemKind;
  alias: string;
  items: ItemRef[];
};

type RememberOption = Extract<AnswerOption, { kind: 'remember_alias' }>;

const refOf = ({ id, name, category, active }: ItemRef): ItemRef => ({
  id,
  name,
  category,
  active,
});

/** Item apagado ou desativado some do apelido (a busca também o ignora). */
function viewOf(alias: StoredAlias, catalog: readonly ItemRef[]): AliasView {
  const items = catalog
    .filter((item) => item.active && alias.itemIds.includes(item.id))
    .map(refOf);
  return { id: alias.id, kind: alias.kind, alias: alias.alias, items };
}

function rememberOptionOf(option: AnswerOption): RememberOption {
  if (option.kind === 'remember_alias') return option;
  throw refineRejection(
    `Opção "${option.id}" (${option.kind}) não ensina apelido: esperado a opção "Lembrar que …" (remember_alias)`,
  );
}

/**
 * Apelidos ensinados por clique (spec da Etapa 1.5, seção 12): só nascem da opção "Lembrar que …" gravada num
 * cartão do dono (a mesma conferência do refino); o modelo nunca cria apelido. Valem para todos os admins.
 *
 * @example await aliases.learn(admin, { messageId: 42, cardIndex: 0, optionId: 'remember' }) // { alias: 'leite ninho', items: [Leite em Pó] }
 */
@Injectable()
export class ItemAliasesService {
  constructor(
    @Inject(ALIAS_REPOSITORY) private readonly aliases: AliasRepository,
    @Inject(ASSISTANT_REPOSITORY)
    private readonly repository: AssistantRepository,
    @Inject(PrismaProductLinesSource) private readonly products: CatalogReader,
    @Inject(PrismaSupplyCatalogSource)
    private readonly supplies: SupplyCatalogReader,
  ) {}

  /** Produtos e depois insumos; apelido sem item válido fica de fora (a busca o ignora). */
  async list(): Promise<AliasView[]> {
    const views = await Promise.all([
      this.viewsOf('PRODUCT'),
      this.viewsOf('SUPPLY'),
    ]);
    return views.flat().filter((view) => view.items.length > 0);
  }

  async learn(user: SessionUser, body: unknown): Promise<AliasView> {
    const click = parseAliasBody(body);
    const answer = await this.repository.findAnswerMessage(
      user.id,
      click.messageId,
    );
    if (!answer) throw answerNotFound(click.messageId);
    const option = rememberOptionOf(recordedOption(answer, click).option);
    const saved = await this.aliases.save({
      kind: option.itemKind,
      alias: normalizeSearch(option.alias),
      itemIds: option.itemIds,
      createdBy: user.id,
    });
    return viewOf(saved, await this.catalogOf(saved.kind));
  }

  async remove(id: number): Promise<void> {
    if (await this.aliases.remove(id)) return;
    throw new NotFoundException(
      `Apelido ${id} não encontrado: esperado o id de um apelido da lista`,
    );
  }

  private async viewsOf(kind: ItemKind): Promise<AliasView[]> {
    const [stored, catalog] = await Promise.all([
      this.aliases.list(kind),
      this.catalogOf(kind),
    ]);
    return stored.map((alias) => viewOf(alias, catalog));
  }

  private catalogOf(kind: ItemKind): Promise<ItemRef[]> {
    return kind === 'PRODUCT'
      ? this.products.products()
      : this.supplies.supplies();
  }
}
