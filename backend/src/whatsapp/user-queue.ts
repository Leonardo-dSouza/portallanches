import { Injectable } from '@nestjs/common';

/** Fila em memória por usuário: o assistente só atende uma pergunta de cada um por vez. Some se o servidor parar. */
@Injectable()
export class UserQueue {
  private readonly tails = new Map<number, Promise<void>>();

  /**
   * Põe o trabalho atrás dos outros do mesmo usuário. Um que falhe não trava os seguintes.
   *
   * @example queue.add(user.id, () => this.process(message))
   */
  add(userId: number, job: () => Promise<void>): void {
    const previous = this.tails.get(userId) ?? Promise.resolve();
    const tail = previous.then(job).catch(() => undefined);
    this.tails.set(userId, tail);
    void tail.then(() => {
      if (this.tails.get(userId) === tail) this.tails.delete(userId);
    });
  }
}
