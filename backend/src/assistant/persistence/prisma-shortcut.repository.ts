import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type {
  NewShortcut,
  ShortcutRepository,
  StoredShortcut,
} from './shortcut-repository.js';

const SHORTCUT_FIELDS = {
  id: true,
  label: true,
  tool: true,
  input: true,
  createdAt: true,
} as const;

/** `assistant_shortcuts` no Prisma, sempre filtrado pelo dono. */
@Injectable()
export class PrismaShortcutRepository implements ShortcutRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  list(userId: number): Promise<StoredShortcut[]> {
    return this.prisma.assistantShortcut.findMany({
      where: { userId },
      select: SHORTCUT_FIELDS,
      orderBy: { id: 'asc' },
    });
  }

  create(userId: number, shortcut: NewShortcut): Promise<StoredShortcut> {
    const input = shortcut.input as Prisma.InputJsonValue;
    return this.prisma.assistantShortcut.create({
      data: { ...shortcut, userId, input },
      select: SHORTCUT_FIELDS,
    });
  }

  async rename(userId: number, id: number, label: string): Promise<boolean> {
    const updated = await this.prisma.assistantShortcut.updateMany({
      where: { id, userId },
      data: { label },
    });
    return updated.count > 0;
  }

  async remove(userId: number, id: number): Promise<boolean> {
    const deleted = await this.prisma.assistantShortcut.deleteMany({
      where: { id, userId },
    });
    return deleted.count > 0;
  }

  find(userId: number, id: number): Promise<StoredShortcut | null> {
    return this.prisma.assistantShortcut.findFirst({
      where: { id, userId },
      select: SHORTCUT_FIELDS,
    });
  }
}
