/**
 * Where a pager scrolled to `x` stands among `count` books that are `step`
 * apart: between `from` and `to`, `share` of the way, and closest to `near`.
 * Runs on the UI thread too.
 */
export function pagerPlace(x: number, step: number, count: number) {
  "worklet";
  const last = Math.max(0, count - 1);
  const at = Math.min(last, Math.max(0, x / step));
  const from = Math.floor(at);
  return {
    from,
    to: Math.min(last, from + 1),
    share: at - from,
    near: Math.round(at),
  };
}
