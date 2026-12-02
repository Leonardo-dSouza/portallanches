import type { TextExport } from '../stock/text-export';

/** Área de transferência e download de mentira: guarda o que seria copiado/baixado. */
export class FakeTextExport implements TextExport {
  copied: string[] = [];
  downloads: { filename: string; text: string }[] = [];
  copyWorks = true;

  async copy(text: string): Promise<boolean> {
    if (this.copyWorks) this.copied.push(text);
    return this.copyWorks;
  }

  download(filename: string, text: string): void {
    this.downloads.push({ filename, text });
  }
}
