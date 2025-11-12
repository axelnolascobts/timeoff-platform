
// Small pagination component
// Renders a compact set of page buttons (first, last, and a small window around current)
// Props: total = total items, page = current page, pageSize, onChange callback
export default function Pagination({
  total = 0,
  page = 1,
  pageSize = 15,
  onChange = () => {},
  className = "",
}) {
  // Compute total pages and ensure current page is within bounds
  const totalPages = Math.max(1, Math.ceil((total || 0) / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);


  // Build a compact page list: include first, last and a small window around current.
  const pages = [];
  const add = (p) => pages.push(p);
  const windowSize = 1; // pages to show on each side of current
  add(1);
  if (currentPage - windowSize > 2) add("...");
  for (
    let p = Math.max(2, currentPage - windowSize);
    p <= Math.min(totalPages - 1, currentPage + windowSize);
    p++
  ) {
    add(p);
  }
  if (currentPage + windowSize < totalPages - 1) add("...");
  if (totalPages > 1) add(totalPages);

  // Navigate to a page (clamped) and trigger onChange if it differs from current
  const goTo = (p) => {
    const clamped = Math.min(Math.max(1, p), totalPages);
    if (clamped !== currentPage) onChange(clamped);
  };

  return (
    <div
      className={`pagination ${className}`}
      role="navigation"
      aria-label="Pagination Navigation"
    >
      <div className="pageControls">
        {pages.map((p, idx) =>
          p === "..." ? (
            <span key={`gap-${idx}`} className="pageGap" aria-hidden>
              …
            </span>
          ) : (
            <button
              key={p}
              className={`pageBtn ${p === currentPage ? "active" : ""}`}
              onClick={() => goTo(p)}
              aria-current={p === currentPage ? "page" : undefined}
              aria-label={`Page ${p}`}
            >
              {p}
            </button>
          )
        )}
      </div>
    </div>
  );
}
