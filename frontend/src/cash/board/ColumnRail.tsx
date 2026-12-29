import type { ReactNode } from 'react';

interface ColumnRailProps {
  title: string;
  /** Quantos pedidos chegaram enquanto a coluna espera para abrir. */
  arrived: number;
  /** A frase da coluna sem nada. */
  empty: string;
  /** Um aviso que não pode sumir com a coluna (o fiado a cobrar). */
  notice?: string | null;
  onExpand(): void;
}

/**
 * A coluna vazia do Quadro, recolhida numa faixa com o nome dela (2026-12-28); o clique abre.
 *
 * @example <ColumnRail title="Entrega" arrived={0} empty="nada em preparo" onExpand={open} />
 */
export function ColumnRail(props: ColumnRailProps) {
  const { title, arrived, empty, notice, onExpand } = props;
  const status = arrived === 1 ? '1 pedido' : `${arrived} pedidos`;
  return (
    <button
      type="button"
      className="board-rail"
      aria-expanded={false}
      title={`Abrir ${title}`}
      data-arrived={arrived > 0 || undefined}
      onClick={onExpand}
    >
      <strong>{title}</strong> <span>{arrived > 0 ? status : empty}</span>
      {notice && (
        <>
          {' '}
          <b>{notice}</b>
        </>
      )}
    </button>
  );
}

/**
 * O título de uma coluna aberta; vazia, ele é a tecla que a recolhe.
 *
 * @example <ColumnTitle onCollapse={null}>A receber</ColumnTitle>
 */
export function ColumnTitle({
  onCollapse,
  children,
}: {
  onCollapse: (() => void) | null;
  children: ReactNode;
}) {
  if (!onCollapse) return <h2>{children}</h2>;
  return (
    <h2>
      <button
        type="button"
        aria-expanded
        title="Recolher a coluna vazia"
        onClick={onCollapse}
      >
        {children}
      </button>
    </h2>
  );
}
