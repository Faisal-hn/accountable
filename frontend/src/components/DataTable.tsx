import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { matchesSearch } from "../lib/search";

type DataTableProps<T> = {
  data: T[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[];
  /** Visible cell texts used for search, in column order. */
  getSearchValues: (row: T) => Array<string | number | null | undefined>;
  /** Accessible name stem, e.g. organization name. */
  getRowLabel: (row: T) => string;
  noun: { singular: string; plural: string };
  search: string;
  onSearchChange: (value: string) => void;
  onRowClick: (row: T) => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
  initialSorting?: SortingState;
  toolbar?: React.ReactNode;
  /** Optional row filter (e.g. status chip) applied before search. */
  filterRow?: (row: T) => boolean;
  /** True when a non-default filter is active, so the count can show "of". */
  filterActive?: boolean;
};

export function DataTable<T>({
  data,
  columns,
  getSearchValues,
  getRowLabel,
  noun,
  search,
  onSearchChange,
  onRowClick,
  onEdit,
  onDelete,
  initialSorting = [],
  toolbar,
  filterRow,
  filterActive = false,
}: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);

  const filtered = useMemo(() => {
    return data
      .filter((row) => (filterRow ? filterRow(row) : true))
      .filter((row) => matchesSearch(search, getSearchValues(row)));
  }, [data, search, getSearchValues, filterRow]);

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const total = data.length;
  const shown = filtered.length;
  const narrowed = (search.trim() || filterActive) && shown !== total;
  const countLabel = narrowed
    ? `${shown} of ${total} ${noun.plural}`
    : `${total} ${total === 1 ? noun.singular : noun.plural}`;

  return (
    <div className="data-table">
      <div className="data-table__toolbar">
        <p className="data-table__count">{countLabel}</p>
        <div className="data-table__controls">
          <input
            type="search"
            className="data-table__search"
            placeholder="Search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            aria-label="Search"
          />
          {toolbar}
        </div>
      </div>
      <div className="data-table__scroll">
        <table className="data-table__table">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const canSort = header.column.getCanSort();
                  const align =
                    (header.column.columnDef.meta as { align?: string } | undefined)
                      ?.align === "right"
                      ? " data-table__th--right"
                      : "";
                  return (
                    <th key={header.id} className={`data-table__th${align}`}>
                      {canSort ? (
                        <button
                          type="button"
                          className="data-table__sort"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          {sorted === "asc" ? (
                            <ArrowUp size={14} aria-hidden />
                          ) : sorted === "desc" ? (
                            <ArrowDown size={14} aria-hidden />
                          ) : null}
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                    </th>
                  );
                })}
                <th className="data-table__th data-table__th--actions">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => {
              const label = getRowLabel(row.original);
              return (
                <tr
                  key={row.id}
                  className="data-table__row"
                  onClick={() => onRowClick(row.original)}
                >
                  {row.getVisibleCells().map((cell) => {
                    const align =
                      (cell.column.columnDef.meta as { align?: string } | undefined)
                        ?.align === "right"
                        ? " data-table__td--right"
                        : "";
                    return (
                      <td key={cell.id} className={`data-table__td${align}`}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </td>
                    );
                  })}
                  <td className="data-table__td data-table__td--actions">
                    <button
                      type="button"
                      className="data-table__icon-btn"
                      aria-label={`Edit ${label}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onEdit(row.original);
                      }}
                    >
                      <Pencil size={16} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="data-table__icon-btn"
                      aria-label={`Delete ${label}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onDelete(row.original);
                      }}
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <style>{`
        .data-table {
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
          min-width: 0;
        }
        .data-table__toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-4);
          flex-wrap: wrap;
        }
        .data-table__count {
          margin: 0;
          color: var(--color-muted);
          font-size: var(--text-body);
        }
        .data-table__controls {
          display: flex;
          align-items: center;
          gap: var(--space-3);
          flex-wrap: wrap;
        }
        .data-table__search {
          width: 200px;
          border: none;
          border-radius: var(--radius-control);
          background: var(--color-well);
          padding: var(--space-2) var(--space-3);
          color: var(--color-ink);
        }
        .data-table__search:focus {
          outline: 2px solid var(--color-sea);
          outline-offset: 0;
        }
        .data-table__scroll {
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          overflow: auto;
          max-height: calc(100vh - 180px);
        }
        .data-table__table {
          width: 100%;
          border-collapse: collapse;
        }
        .data-table__th {
          position: sticky;
          top: 0;
          z-index: 1;
          background: var(--color-panel);
          text-align: left;
          font-size: var(--text-label);
          font-weight: 500;
          color: var(--color-muted);
          padding: var(--space-3) var(--space-4);
          white-space: nowrap;
        }
        .data-table__th--actions {
          width: 88px;
        }
        .data-table__th--right,
        .data-table__td--right {
          text-align: right;
        }
        .data-table__th--right .data-table__sort {
          justify-content: flex-end;
          width: 100%;
        }
        .data-table__sort {
          display: inline-flex;
          align-items: center;
          gap: var(--space-1);
          border: none;
          background: transparent;
          padding: 0;
          font: inherit;
          color: inherit;
          cursor: pointer;
        }
        .data-table__row {
          cursor: pointer;
        }
        .data-table__row:nth-child(even) {
          background: rgba(7, 59, 76, 0.03);
        }
        .data-table__row:hover {
          background: rgba(7, 59, 76, 0.06);
        }
        .data-table__td {
          padding: var(--space-3) var(--space-4);
          font-size: var(--text-body);
          vertical-align: middle;
        }
        .data-table__td--actions {
          white-space: nowrap;
          text-align: right;
        }
        .data-table__icon-btn {
          border: none;
          background: transparent;
          color: var(--color-muted);
          padding: var(--space-1);
          border-radius: var(--radius-control);
          cursor: pointer;
          vertical-align: middle;
        }
        .data-table__icon-btn:hover {
          color: var(--color-ink);
          background: var(--color-well);
        }
        .visually-hidden {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
          border: 0;
        }
        .mono {
          font-family: var(--font-mono);
        }
        .muted {
          color: var(--color-muted);
        }
        .link {
          color: var(--color-sea-text);
          text-decoration: none;
        }
        .link:hover {
          text-decoration: underline;
        }
      `}</style>
    </div>
  );
}
