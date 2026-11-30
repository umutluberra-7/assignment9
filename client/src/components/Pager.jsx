// Previous / next page controls based on the X-Total-Count header
export default function Pager({ page, total, limit, onPageChange }) {
  const pageCount = Math.max(1, Math.ceil(total / limit));
  return (
    <nav className="card pager">
      <button type="button" className="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        ← Previous
      </button>
      <span>Page {page} of {pageCount} · {total} book(s)</span>
      <button type="button" className="secondary" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
        Next →
      </button>
    </nav>
  );
}