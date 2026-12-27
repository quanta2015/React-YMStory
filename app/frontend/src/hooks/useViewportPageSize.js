import { useEffect, useRef, useState } from "react";

/**
 * Measures the available height of a desktop flex-1 table container via ResizeObserver
 * (accounting for actual thead height, compact pagination, and horizontal scrollbar)
 * so tables paginate cleanly without vertical clipping on 1280px-1440px+ laptops.
 */
export default function useViewportPageSize({
  rowHeight = 44,
  headerHeight = 40,
  paginationHeight = 42,
  minRows = 3,
  fallback = 8,
  mobileFallback = 10,
  headerSelector = ".ant-table-thead",
  contentSelector = ".ant-table-content"
} = {}) {
  const containerRef = useRef(null);
  const [pageSize, setPageSize] = useState(fallback);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const compute = () => {
      if (window.innerWidth <= 768) {
        setPageSize((prev) => (prev === mobileFallback ? prev : mobileFallback));
        return;
      }
      const thead = el.querySelector(headerSelector);
      const actualHeader = thead && thead.offsetHeight > 0 ? thead.offsetHeight : headerHeight;
      const scrollContent = el.querySelector(contentSelector);
      const hasHScroll = scrollContent ? scrollContent.scrollWidth > scrollContent.clientWidth + 2 : true;
      const hScrollAllowance = hasHScroll ? 18 : 0;

      const available = el.clientHeight - actualHeader - paginationHeight - hScrollAllowance - 6;
      if (available <= 0) return;
      const next = Math.max(minRows, Math.floor(available / rowHeight));
      setPageSize((prev) => (prev === next ? prev : next));
    };

    compute();
    const rafId = requestAnimationFrame(compute);
    const observer = new ResizeObserver(compute);
    observer.observe(el);
    window.addEventListener("resize", compute);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", compute);
    };
  }, [rowHeight, headerHeight, paginationHeight, minRows, mobileFallback, headerSelector, contentSelector]);

  return { containerRef, pageSize };
}
