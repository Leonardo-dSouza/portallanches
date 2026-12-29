/** O que o bot perguntou e está esperando em texto. */
export type AskedField =
  'item' | 'quantity' | 'amount' | 'discount' | 'place' | 'type' | 'date';

/** Além dos campos em correção: tudo o que falta de uma vez, ou o "sim" do resumo que acabou de aparecer. */
export type WaitingFor = AskedField | 'missing' | 'confirm';

/** Uma linha do lançamento: um insumo que entra no estoque ou só o que foi pago. */
export interface DraftLine {
  /** Como a pessoa escreveu, com a quantidade ("3 pães"): vira a descrição de quem não é insumo. */
  typed: string;
  /** Sem a quantidade, para procurar o insumo. */
  name: string;
  /** Nulo: só o gasto (ou ainda sem resposta, quando `settled` é falso). */
  supply: { id: number; name: string } | null;
  /** Falso: falta a pessoa dizer qual item é. */
  settled: boolean;
  /** Na embalagem de `packageName`, ou na unidade de contagem quando ela é nula. */
  quantity: string | null;
  /** Até o item ser escolhido, a palavra que a pessoa escreveu ("caixas"); depois, o nome no cadastro. */
  packageName: string | null;
  /** Valor só desta linha; nulo quando a pessoa deu só o total. */
  amount: string | null;
}

/** O gasto em conversa, do primeiro texto ao Confirmar. */
export interface ExpenseDetails {
  lines: DraftLine[];
  /** O valor escrito, com 2 casas. */
  amount: string | null;
  /** O valor escrito já é o que saiu do bolso ("paguei"), ou é o cheio, antes do desconto. */
  amountIs: 'full' | 'paid';
  discount: string | null;
  place: string | null;
  /** A pergunta do lugar já foi respondida ou pulada. */
  placeSettled: boolean;
  expenseTypeId: number | null;
  /** Noite do sistema (`YYYY-MM-DD`), fixada quando o lançamento nasce. */
  businessDate: string;
  /** Como a noite estava no resumo que a pessoa viu. */
  nightClosed: boolean;
  /** Já mostrou o resumo: não some quando começa outro lançamento. */
  summarized: boolean;
  asked: { field: WaitingFor; line: number; until: string } | null;
}

export interface ActionDraft {
  id: number;
  userId: number;
  version: number;
  details: ExpenseDetails;
}

/** Rascunho com o destino dele, para responder ao botão de um que já acabou. */
export interface StoredDraft extends ActionDraft {
  status: 'OPEN' | 'DONE' | 'CANCELED';
  /** O que foi gravado, como "gasto #153". */
  resultText: string | null;
}
