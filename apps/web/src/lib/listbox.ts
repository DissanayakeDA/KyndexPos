/** The option an arrow key moves to: one step, kept within the list. */
export function stepOption(
  active: number,
  key: 'ArrowDown' | 'ArrowUp',
  count: number,
): number {
  const next = key === 'ArrowDown' ? active + 1 : active - 1;
  return Math.min(Math.max(next, 0), Math.max(count - 1, 0));
}

/**
 * Scrolls a dropdown list just enough to show its option at `index`, without
 * scrolling the page. Call it on arrow-key moves only: doing it on hover would
 * slide the list under a mouse that has not moved.
 */
export function revealOption(list: HTMLElement | null, index: number): void {
  const option = list?.children[index];
  if (!list || !(option instanceof HTMLElement)) return;
  const padding = parseFloat(getComputedStyle(list).paddingTop) || 0;
  const top = option.offsetTop - padding;
  const bottom = option.offsetTop + option.offsetHeight + padding;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight)
    list.scrollTop = bottom - list.clientHeight;
}
