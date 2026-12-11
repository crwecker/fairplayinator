/**
 * Trailing throttle: the first call schedules `fn` after `ms`; further calls inside
 * that window are absorbed. `cancel` drops a pending call, `flush` runs it now.
 */
export function trailingThrottle(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    call() {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        fn();
      }, ms);
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
    flush() {
      if (!timer) return;
      clearTimeout(timer);
      timer = null;
      fn();
    },
    get pending() {
      return timer !== null;
    },
  };
}
