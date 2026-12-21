// Reserve a slot during verification to avoid admitting an unbounded last attempt.
// Success, capacity errors and unavailable storage release it without a strike.
export function loginFailures(now = () => performance.now()) {
  const windowMs = 15 * 60_000;
  const entries = new Map<string, { failures: number[]; pending: number }>();
  return (key: string) => {
    const time = now();
    let earliest = Infinity;
    for (const [id, entry] of entries) {
      const { failures, pending } = entry;
      while (failures.length && failures[0]! <= time - windowMs) failures.shift();
      if (!pending && !failures.length) entries.delete(id);
      else earliest = Math.min(earliest, pending ? time + 1000 : failures.at(-1)! + windowMs);
    }
    const retry = (until: number) => Math.max(1, Math.ceil((until - time) / 1000));
    const entry = entries.get(key) ?? { failures: [], pending: 0 };
    if (entry.pending + entry.failures.length >= 10) {
      return entry.pending ? 1 : retry(entry.failures[0]! + windowMs);
    }
    if (entries.size >= 1024 && !entries.has(key)) return retry(earliest);
    entries.set(key, entry);
    entry.pending++;
    return (failed: boolean) => {
      entry.pending--;
      if (failed) entry.failures.push(now());
      if (!entry.pending && !entry.failures.length) entries.delete(key);
    };
  };
}
