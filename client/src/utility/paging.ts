/**
 * Zero-based index of the last page; 0 for an empty list. A list whose last
 * page lost its last item (approved, closed, here or in another tab) uses it
 * to step back instead of showing an empty page:
 * `if (data && page > lastPage(data.total, size)) setPage(lastPage(...))`.
 * Setting state while rendering is React's documented way to adjust state to
 * new data without an extra effect and an extra paint.
 */
export function lastPage(total: number, pageSize: number): number {
  return Math.max(0, Math.ceil(total / pageSize) - 1);
}
