'use client';

import React from 'react';

interface PaginationProps {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  itemLabel?: string;
  onPageChange: (page: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  pageSize,
  totalItems,
  itemLabel = 'records',
  onPageChange,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const start = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const end = Math.min(totalItems, currentPage * pageSize);

  const pageNumbers: number[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1) {
      pageNumbers.push(p);
    }
  }

  return (
    <footer className="px-gutter-lg py-gutter-md border-t border-border-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm bg-light-surface-container-low">
      <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
        Showing {start}–{end} of {totalItems} {itemLabel}
      </span>

      <nav aria-label="Pagination" className="flex items-center gap-gutter-xs flex-wrap">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="px-gutter-sm py-gutter-xs rounded border border-border-subtle bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Previous
        </button>

        {pageNumbers.map((p, idx) => {
          const prev = pageNumbers[idx - 1];
          const showEllipsis = prev && p - prev > 1;
          return (
            <React.Fragment key={p}>
              {showEllipsis && (
                <span className="px-gutter-xs font-body text-body-sm text-light-on-surface-variant">
                  ...
                </span>
              )}
              <button
                type="button"
                aria-current={p === currentPage ? 'page' : undefined}
                onClick={() => onPageChange(p)}
                className={`px-gutter-sm py-gutter-xs rounded border font-label text-label-md tabular-nums ${
                  p === currentPage
                    ? 'border-light-primary bg-light-primary text-light-on-primary'
                    : 'border-border-subtle bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container'
                }`}
              >
                {p}
              </button>
            </React.Fragment>
          );
        })}

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="px-gutter-sm py-gutter-xs rounded border border-border-subtle bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Next
        </button>
      </nav>
    </footer>
  );
};
