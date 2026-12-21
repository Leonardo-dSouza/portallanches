import type { ItemKind } from '../contracts/answer-parts.js';
import type {
  AliasRepository,
  NewAlias,
  StoredAlias,
} from './alias-repository.js';
import type {
  NewShortcut,
  ShortcutRepository,
  StoredShortcut,
} from './shortcut-repository.js';

/** Apelidos em memória, com o mesmo "kind + alias único" do banco. */
export class FakeAliasRepository implements AliasRepository {
  private aliases: StoredAlias[] = [];
  private nextId = 1;

  constructor(private readonly clock: () => Date) {}

  async list(kind: ItemKind): Promise<StoredAlias[]> {
    return this.aliases.filter((item) => item.kind === kind);
  }

  async save(alias: NewAlias): Promise<StoredAlias> {
    const found = this.aliases.find(
      (item) => item.kind === alias.kind && item.alias === alias.alias,
    );
    if (found) return Object.assign(found, alias);
    const stored = { ...alias, id: this.nextId++, createdAt: this.clock() };
    this.aliases.push(stored);
    return stored;
  }

  async remove(id: number): Promise<boolean> {
    const before = this.aliases.length;
    this.aliases = this.aliases.filter((item) => item.id !== id);
    return this.aliases.length < before;
  }
}

type OwnedShortcut = StoredShortcut & { userId: number };

/** Perguntas salvas em memória, sempre filtradas pelo dono. */
export class FakeShortcutRepository implements ShortcutRepository {
  private shortcuts: OwnedShortcut[] = [];
  private nextId = 1;

  constructor(private readonly clock: () => Date) {}

  private owned(userId: number, id: number): OwnedShortcut | undefined {
    return this.shortcuts.find(
      (item) => item.id === id && item.userId === userId,
    );
  }

  private view({ userId: _owner, ...shortcut }: OwnedShortcut): StoredShortcut {
    return shortcut;
  }

  async list(userId: number): Promise<StoredShortcut[]> {
    return this.shortcuts
      .filter((item) => item.userId === userId)
      .map((item) => this.view(item));
  }

  async create(userId: number, shortcut: NewShortcut): Promise<StoredShortcut> {
    const stored = {
      ...shortcut,
      userId,
      id: this.nextId++,
      createdAt: this.clock(),
    };
    this.shortcuts.push(stored);
    return this.view(stored);
  }

  async rename(userId: number, id: number, label: string): Promise<boolean> {
    const found = this.owned(userId, id);
    if (found) found.label = label;
    return found !== undefined;
  }

  async remove(userId: number, id: number): Promise<boolean> {
    const found = this.owned(userId, id);
    this.shortcuts = this.shortcuts.filter((item) => item !== found);
    return found !== undefined;
  }

  async find(userId: number, id: number): Promise<StoredShortcut | null> {
    const found = this.owned(userId, id);
    return found ? this.view(found) : null;
  }
}
