import React, { createContext, useContext, useState } from "react";
import { Search, FileText } from "lucide-react";

export const RecordsLanguage = createContext(false);

export function EmptyState({
  title,
  description,
  action,
  filtered = false,
}: {
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  filtered?: boolean;
}) {
  const Icon = filtered ? Search : FileText;
  return (
    <div className="empty records-empty">
      <Icon size={28} aria-hidden="true" />
      <div role="status">
        <p className="empty-title">{title}</p>
        {description && <p>{description}</p>}
      </div>
      {action && (
        <button type="button" className="btn" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}

/** Shared table semantics for workspace, business details and mobile records. */
export function RecordsTable({
  heads,
  rows,
  className = "table-scroll",
  empty,
  paginate = false,
}: {
  heads: string[];
  rows: React.ReactNode[][];
  className?: string;
  empty?: React.ReactNode;
  paginate?: boolean;
}) {
  const en = useContext(RecordsLanguage);
  const [requestedPage, setPage] = useState(1);
  const pageSize = 25;
  const pages = paginate ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
  const page = Math.min(requestedPage, pages);
  const visibleRows = paginate
    ? rows.slice((page - 1) * pageSize, page * pageSize)
    : rows;
  const monetary = heads.map((h) =>
    /金额|售价|成本|未结清|应收金额|实收金额|单价|^(?:amount|price|unit price|list price|cost|outstanding|balance|total)(?:$|\s*[(\/])/i.test(
      h,
    ),
  );
  return (
    <div
      className={className}
      data-long-list={(paginate && visibleRows.length > 12) || undefined}
    >
      {rows.length ? (
        <>
          <table role="table" className="records-grid">
            <thead role="rowgroup">
              <tr role="row">
                {heads.map((h, index) => (
                  <th
                    key={index}
                    scope="col"
                    role="columnheader"
                    data-money={monetary[index] || undefined}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {visibleRows.map((row, index) => (
                <tr key={index} role="row">
                  {row.map((cell, col) => (
                    <td
                      key={col}
                      role="cell"
                      data-label={heads[col]}
                      data-money={monetary[col] || undefined}
                      data-action={
                        /^(操作|Actions?)$/i.test(heads[col]) || undefined
                      }
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <div
              className="records-pager"
              role="group"
              aria-label={en ? "Table pages" : "表格分页"}
            >
              <span role="status">
                {(page - 1) * pageSize + 1}–
                {Math.min(page * pageSize, rows.length)} / {rows.length}
              </span>
              <button
                className="btn"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {en ? "Previous page" : "上一页"}
              </button>
              <button
                className="btn"
                disabled={page === pages}
                onClick={() => setPage(page + 1)}
              >
                {en ? "Next page" : "下一页"}
              </button>
            </div>
          )}
        </>
      ) : (
        empty || (
          <EmptyState
            title={en ? "No records yet" : "暂无记录"}
            description={
              en
                ? "Records available to your account will appear here."
                : "当前账号可查看的记录会显示在这里。"
            }
          />
        )
      )}
    </div>
  );
}
