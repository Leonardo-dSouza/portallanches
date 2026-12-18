import type { ReceiptModel } from './receipt-model';
import { TicketItems } from './TicketItems';

// Faixa invertida no topo: a chapa vê de longe que é a mesma comanda alterada (2026-10-15),
// uma adição de itens (2026-11-08) ou que é a comida da equipe (2026-10-23).
const ALERTS: Partial<Record<ReceiptModel['kind'], string>> = {
  changed: 'PEDIDO ALTERADO',
  staff: 'CONSUMO INTERNO',
  added: 'ADIÇÃO',
};

function TicketHead({ receipt }: { receipt: ReceiptModel }) {
  const alert = ALERTS[receipt.kind];
  return (
    <>
      {alert && <p className="ticket-alert">{alert}</p>}
      {/* O tipo na linha do número desde 2026-12-17 (72 mm): ela só tinha o número e a hora.
          O tipo à esquerda, o número no meio e a hora à direita (desenho do usuário). */}
      <header className="ticket-head">
        <span className="ticket-kind">{receipt.kindLabel}</span>
        <span className="ticket-number">{receipt.number}</span>
        <span className="ticket-time">{receipt.time}</span>
      </header>
      {receipt.name && <p className="ticket-name">{receipt.name}</p>}
      {receipt.address.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {/* Logo abaixo do endereço, só os números (pedido do usuário, 2026-11-21): o motoboy
          pede o código ao cliente e só entrega a quem disser este. */}
      {receipt.deliveryCode && (
        <p className="ticket-code">{receipt.deliveryCode}</p>
      )}
    </>
  );
}

/**
 * COMER ou VIAGEM grande e no meio, entre os itens e o total (2026-11-10, pedido do dono: no topo,
 * abaixo do "Balcão", a cozinha não via; ali ela lê junto com o que vai embalar).
 */
function TicketDining({ receipt }: { receipt: ReceiptModel }) {
  if (!receipt.diningOption) return null;
  return (
    <p className="ticket-block ticket-dining">
      {receipt.diningOption === 'EAT_IN' ? 'COMER' : 'VIAGEM'}
    </p>
  );
}

/** O que saiu na edição, riscado no fim dos itens: a chapa não faz. */
function TicketRemoved({ receipt }: { receipt: ReceiptModel }) {
  if (receipt.removed.length === 0) return null;
  return (
    <section className="ticket-block ticket-removed">
      {receipt.removed.map((item) => (
        <p key={item.key}>SAIU: {item.title}</p>
      ))}
    </section>
  );
}

function TicketFoot({ receipt }: { receipt: ReceiptModel }) {
  if (receipt.totals.length === 0) return null;
  return (
    <section className="ticket-block">
      <dl className="ticket-totals">
        {receipt.totals.map((total) => (
          <div key={total.label}>
            <dt>{total.label}</dt>
            <dd>{total.value}</dd>
          </div>
        ))}
      </dl>
      {receipt.payment.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </section>
  );
}

/**
 * A comanda da térmica (58 mm em 2026-10-10; 80 mm desde 2026-12-17): número e hora, tipo e nome, endereço da
 * entrega, itens (o lanche em duas linhas desde 2026-10-11, ver `TicketItems`), totais e
 * pagamento. Preto no branco; o driver do Windows desenha como imagem, então os acentos saem.
 */
export function Ticket({ receipt }: { receipt: ReceiptModel }) {
  const label = receipt.number || `do consumo de ${receipt.name}`;
  return (
    <article className="ticket" aria-label={`Comanda ${label}`}>
      <TicketHead receipt={receipt} />
      <section className="ticket-block">
        <TicketItems items={receipt.items} prices={receipt.showPrices} />
      </section>
      <TicketRemoved receipt={receipt} />
      <TicketDining receipt={receipt} />
      <TicketFoot receipt={receipt} />
    </article>
  );
}
