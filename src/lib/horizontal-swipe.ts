export function horizontalSwipe(threshold: number, move: (step: number, event: TouchEvent) => void) {
  let start: Touch | undefined;
  return {
    touchstart(event: TouchEvent) {
      start = event.touches.length === 1 ? event.touches[0] : undefined;
    },
    touchcancel() { start = undefined; },
    touchend(event: TouchEvent) {
      if (!start || event.touches.length) return;
      const end = event.changedTouches[0];
      const dx = end.clientX - start.clientX;
      const dy = end.clientY - start.clientY;
      start = undefined;
      if (Math.abs(dx) > Math.max(threshold, Math.abs(dy))) move(dx < 0 ? 1 : -1, event);
    },
  };
}
