/**
 * Baseline of a rule guard: the reviewed list of violations the guard already knew about when it was written.
 * `baselines/<name>.txt`, one `key | note` per line (`#` starts a comment).
 *
 * A guard passes only when what it finds equals its baseline: a violation that is not listed fails (no new ones),
 * and a listed line that no longer matches anything fails too (the list is pruned as violations are fixed, so it
 * can only shrink). The number of lines is therefore the real number of open violations; `check.ps1` prints it.
 * Same contract as `backend/ShdOneErp.Tests/Architecture/GuardBaseline.cs`.
 */
const baselineFiles = import.meta.glob<string>('./baselines/*.txt', { query: '?raw', import: 'default', eager: true });

export function parseBaseline(name: string, text: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const bar = line.indexOf('|');
    const key = (bar < 0 ? line : line.slice(0, bar)).trim();
    const note = bar < 0 ? '' : line.slice(bar + 1).trim();
    if (!note) throw new Error(`Baseline '${name}': the line for '${key}' has no note. Format: key | note.`);
    if (entries.has(key)) throw new Error(`Baseline '${name}': '${key}' is listed twice.`);
    entries.set(key, note);
  }
  return entries;
}

export function loadBaseline(name: string): Map<string, string> {
  const text = baselineFiles[`./baselines/${name}.txt`];
  if (text === undefined) throw new Error(`Baseline file src/test/guards/baselines/${name}.txt does not exist.`);
  return parseBaseline(name, text);
}

/** Null when `found` equals the baseline, otherwise the failure message. */
export function compareWithBaseline(name: string, baseline: Map<string, string>, found: string[], rule: string, fix: string): string | null {
  const foundSet = new Set(found);
  const added = [...foundSet].filter((key) => !baseline.has(key)).sort();
  const stale = [...baseline.keys()].filter((key) => !foundSet.has(key)).sort();
  if (added.length === 0 && stale.length === 0) return null;

  const message = [rule];
  if (added.length > 0) message.push(`${added.length} NEW violation(s) - ${fix}`, ...added.map((key) => `  + ${key}`));
  if (stale.length > 0) {
    message.push(
      `${stale.length} baseline line(s) no longer match anything - delete them from src/test/guards/baselines/${name}.txt (the list only shrinks):`,
      ...stale.map((key) => `  - ${key}`),
    );
  }
  message.push(`Known violations in baselines/${name}.txt: ${baseline.size}. Found now: ${foundSet.size}.`);
  return message.join('\n');
}

/**
 * Keys for line-level violations that stay stable when lines move: `path#1`, `path#2`, ... per file.
 * One more occurrence in a file is a new key, one fewer makes the last key stale.
 */
export function occurrenceKeys(pathPerOccurrence: string[]): string[] {
  const seen = new Map<string, number>();
  return pathPerOccurrence.map((path) => {
    const next = (seen.get(path) ?? 0) + 1;
    seen.set(path, next);
    return `${path}#${next}`;
  });
}
