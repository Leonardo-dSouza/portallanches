import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type { ItemKind } from '../contracts/answer-parts.js';
import type {
  AliasRepository,
  NewAlias,
  StoredAlias,
} from './alias-repository.js';

const ALIAS_FIELDS = {
  id: true,
  kind: true,
  alias: true,
  itemIds: true,
  createdBy: true,
  createdAt: true,
} as const;

/** `assistant_item_aliases` no Prisma. */
@Injectable()
export class PrismaAliasRepository implements AliasRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  list(kind: ItemKind): Promise<StoredAlias[]> {
    return this.prisma.assistantItemAlias.findMany({
      where: { kind },
      select: ALIAS_FIELDS,
      orderBy: { alias: 'asc' },
    });
  }

  save(alias: NewAlias): Promise<StoredAlias> {
    const { kind, itemIds, createdBy } = alias;
    return this.prisma.assistantItemAlias.upsert({
      where: { kind_alias: { kind, alias: alias.alias } },
      create: alias,
      update: { itemIds, createdBy },
      select: ALIAS_FIELDS,
    });
  }

  async remove(id: number): Promise<boolean> {
    const deleted = await this.prisma.assistantItemAlias.deleteMany({
      where: { id },
    });
    return deleted.count > 0;
  }
}
