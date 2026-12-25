const counters = new Map<string, number>();

/** A new id that is unique in the page for as long as it runs: uid("tip") gives "dl-tip-1", then "dl-tip-2" ... */
export function uid(prefix: string): string {
  const n = (counters.get(prefix) ?? 0) + 1;
  counters.set(prefix, n);
  return `dl-${prefix}-${n}`;
}
