import { useState, type ReactNode } from 'react';

/** Até aqui a tabela abre inteira; passou disso, "Ver todos (N)" abre o resto no lugar. */
export const VISIBLE_ROWS = 10;

export interface CardColumn {
  label: string;
  numeric?: boolean;
}

interface CardTableProps<T> {
  title: string;
  /** Linha pequena do título: período, datas ou um aviso. */
  subtitle?: string | null;
  columns: CardColumn[];
  rows: T[];
  rowKey: (row: T) => string | number;
  /** As células de uma linha (o nome em `<th scope="row">`, números com `className="num"`). */
  renderRow: (row: T) => ReactNode;
  /** Células da linha de total, no `tfoot`. */
  footer?: ReactNode;
  /** Sem linhas, isto no lugar da tabela (os botões de período continuam embaixo). */
  empty?: string;
}

function EmptyTable(props: {
  title: string;
  subtitle?: string | null;
  empty: string;
}) {
  return (
    <div className="card-table-wrap">
      <p className="card-notes">
        <strong className="card-title">{props.title}</strong>
        {props.subtitle && (
          <span className="card-subtitle">{props.subtitle}</span>
        )}
        <span>{props.empty}</span>
      </p>
    </div>
  );
}

function ColumnHeads({ columns }: { columns: CardColumn[] }) {
  return (
    <thead>
      <tr>
        {columns.map((column) => (
          <th
            key={column.label}
            scope="col"
            className={column.numeric ? 'num' : undefined}
          >
            {column.label}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/**
 * Tabela de um cartão: título com o período, números à direita sem quebra, total no rodapé e corte em 10 linhas.
 *
 * @example <CardTable title="Estoque" columns={[{ label: 'Insumo' }]} rows={rows} rowKey={(r) => r.id} renderRow={cells} />
 */
export function CardTable<T>(props: CardTableProps<T>) {
  const { title, subtitle, columns, rows, rowKey, renderRow, footer } = props;
  const [expanded, setExpanded] = useState(false);
  const { empty } = props;
  if (rows.length === 0 && empty !== undefined)
    return <EmptyTable title={title} subtitle={subtitle} empty={empty} />;
  const shown = expanded ? rows : rows.slice(0, VISIBLE_ROWS);
  return (
    <div className="card-table-wrap">
      <div className="table-scroll">
        <table className="table card-table">
          <caption>
            <strong className="card-title">{title}</strong>
            {subtitle && <span className="card-subtitle">{subtitle}</span>}
          </caption>
          <ColumnHeads columns={columns} />
          <tbody>
            {shown.map((row) => (
              <tr key={rowKey(row)}>{renderRow(row)}</tr>
            ))}
          </tbody>
          {footer && (
            <tfoot>
              <tr className="totals">{footer}</tr>
            </tfoot>
          )}
        </table>
      </div>
      {shown.length < rows.length && (
        <button
          type="button"
          className="button-ghost button-sm"
          onClick={() => setExpanded(true)}
        >
          Ver todos ({rows.length})
        </button>
      )}
    </div>
  );
}
