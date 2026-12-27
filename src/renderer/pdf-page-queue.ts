/** Reads one page at a time: a concept can hold figures from more pages than the main process renders at once. */
export function createPageQueue<T>() {
  const entries = new Map<string, { promise: Promise<T>; waiting: number }>();
  let tail: Promise<unknown> = Promise.resolve();
  return (key: string, read: () => Promise<T>) => {
    let entry = entries.get(key);
    if (!entry) {
      const created = { waiting: 0 } as { promise: Promise<T>; waiting: number };
      created.promise = tail.then(() => {
        if (!created.waiting) throw new Error('The page is no longer shown.');
        return read();
      }).finally(() => { entries.delete(key); });
      tail = created.promise.catch(() => {});
      entries.set(key, created); entry = created;
    }
    const current = entry; let released = false;
    current.waiting++;
    return { promise: current.promise, release() { if (!released) { released = true; current.waiting--; } } };
  };
}
