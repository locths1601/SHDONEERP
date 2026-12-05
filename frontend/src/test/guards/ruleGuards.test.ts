import { describe, expect, it } from 'vitest';
import { compareWithBaseline, loadBaseline, occurrenceKeys, parseBaseline } from './baseline';

/**
 * Mechanical frontend rules as tests (the repo has no ESLint). Each guard scans the source text of `src/`.
 * A rule that needs judgement does not belong here: it goes to CODING_STANDARDS.md as "review by reading".
 */
const rawSources = import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

const isTestFile = (path: string) => path.includes('/__tests__/') || /\.test\.tsx?$/.test(path) || path.startsWith('test/');

/** Comments talk about `fetch(...)` without calling it; a `//` right after `:` is a URL, not a comment. */
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*$/gm, '');

/** Production source files, path relative to `src/` (e.g. `features/comm/service.ts`). */
const files = Object.entries(rawSources)
  .map(([key, source]) => ({ path: key.replace(/^\/src\//, ''), source: withoutComments(source) }))
  .filter((file) => !isTestFile(file.path))
  .sort((a, b) => a.path.localeCompare(b.path));

const occurrences = (pattern: RegExp, inFiles = files): string[] =>
  occurrenceKeys(inFiles.flatMap((file) => Array.from(file.source.matchAll(pattern), () => file.path)));

describe('rule guards', () => {
  it('scans the real source tree', () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files.some((file) => file.path === 'lib/apiClient.ts')).toBe(true);
  });

  /**
   * Rule 20 section 3: no `fetch()` / `axios` outside the API client. A request that does not go through
   * `apiClient` skips the session refresh on 401, so it fails for a user whose access token has just expired.
   */
  describe('network calls go through lib/apiClient.ts', () => {
    const NETWORK_CALL =
      /(?<![\w.$])fetch\s*\(|\b(?:window|globalThis|self)\.fetch\s*\(|\bnew\s+XMLHttpRequest\b|\bfrom\s+['"]axios['"]|\baxios\s*[.(]/g;

    const THE_ONE_PLACE = 'lib/apiClient.ts';

    /** Decided exceptions. Key: an occurrence key (`path#n`). Add one only with its reason. */
    const BY_DESIGN: Record<string, string> = {
      'features/comm/service.ts#1':
        'public unsubscribe page (SCR-PUB-01): the request must not carry the session token nor send the visitor to /login on 401',
    };

    it('no direct fetch / XMLHttpRequest / axios outside the API client', () => {
      const found = occurrences(NETWORK_CALL, files.filter((file) => file.path !== THE_ONE_PLACE));
      const notDecided = found.filter((key) => !(key in BY_DESIGN));

      const failure = compareWithBaseline(
        'direct-network-calls',
        loadBaseline('direct-network-calls'),
        notDecided,
        'Rule 20 section 3: network calls go through lib/apiClient.ts (it refreshes the session on 401).',
        'use apiClient.get/post/put/delete/upload, or apiClient.fetchRaw(path, init) for a file download.',
      );
      if (failure) expect.fail(failure);
    });

    it('every decided exception still exists', () => {
      const found = new Set(occurrences(NETWORK_CALL, files.filter((file) => file.path !== THE_ONE_PLACE)));
      expect(Object.keys(BY_DESIGN).filter((key) => !found.has(key))).toEqual([]);
    });
  });

  /**
   * Rule 25 section 4: a working page uses the full width. `max-w-7xl` / `6xl` / `5xl` and `container mx-auto`
   * around a page leave two empty bands on a wide screen. Shared components (Modal sizes) are outside this rule.
   */
  it('no narrow page container in features/ and pages/', () => {
    const NARROW_CONTAINER = /\bmax-w-(?:7xl|6xl|5xl)\b|\bcontainer\s+mx-auto\b/g;
    const pages = files.filter((file) => /^(features|pages)\//.test(file.path) && file.path.endsWith('.tsx'));

    expect(occurrences(NARROW_CONTAINER, pages)).toEqual([]);
  });

  /**
   * Rule 25 section 4: a work area's height is measured, never guessed. `h-[calc(100dvh-215px)]` /
   * `max-h-[calc(100dvh-…)]` hard-codes what the header and toolbar above are thought to take; when they take
   * less, an empty band shows under the grid footer (Hồ sơ du học 360°, 2026-12-05), when more the page scrolls
   * twice. Use `<DataGrid>`, `<BaseDataGrid fitViewport>` or `useViewportFitHeight()`. Shared components
   * (Modal, Drawer, Popover heights) are outside this rule.
   */
  it('no guessed viewport height (calc(100dvh - N)) in features/ and pages/', () => {
    const GUESSED_HEIGHT = /\b(?:max-|min-)?h-\[calc\(100d?vh\s*-/g;
    const pages = files.filter((file) => /^(features|pages)\//.test(file.path) && file.path.endsWith('.tsx'));

    const failure = compareWithBaseline(
      'guessed-viewport-heights',
      loadBaseline('guessed-viewport-heights'),
      occurrences(GUESSED_HEIGHT, pages),
      'Rule 25 section 4: a grid / board / work area fills the screen by measuring, not by calc(100dvh - a guess).',
      'use <DataGrid>, <BaseDataGrid fitViewport> or useViewportFitHeight() from hooks/useViewportFitHeight.ts.',
    );
    if (failure) expect.fail(failure);
  });

  /**
   * Rule 25 section 2: no browser `alert()` / `confirm()`. A dangerous action asks through `ConfirmDialog`,
   * a message goes through the toast. (A local helper must not be called `alert` or `confirm` either.)
   */
  it('no window.alert / window.confirm', () => {
    const BROWSER_DIALOG = /(?<![\w.$])(?:alert|confirm)\s*\(|\b(?:window|globalThis)\.(?:alert|confirm)\s*\(/g;

    expect(occurrences(BROWSER_DIALOG)).toEqual([]);
  });
});

describe('guard baseline contract', () => {
  const baseline = parseBaseline('demo', '# comment\n\nold/file.ts#1 | known since the guard was written\n');

  it('passes when what is found equals the baseline', () => {
    expect(compareWithBaseline('demo', baseline, ['old/file.ts#1'], 'rule', 'fix')).toBeNull();
  });

  it('fails on a violation that is not listed', () => {
    const failure = compareWithBaseline('demo', baseline, ['old/file.ts#1', 'new/file.ts#1'], 'rule', 'fix it properly');
    expect(failure).toContain('1 NEW violation(s) - fix it properly');
    expect(failure).toContain('+ new/file.ts#1');
  });

  it('fails on a listed line that no longer matches anything, so the list is pruned', () => {
    const failure = compareWithBaseline('demo', baseline, [], 'rule', 'fix');
    expect(failure).toContain('- old/file.ts#1');
    expect(failure).toContain('the list only shrinks');
  });

  it('rejects a line without a note', () => {
    expect(() => parseBaseline('demo', 'some/file.ts#1')).toThrow('has no note');
  });

  it('numbers the occurrences per file', () => {
    expect(occurrenceKeys(['a.ts', 'b.ts', 'a.ts'])).toEqual(['a.ts#1', 'b.ts#1', 'a.ts#2']);
  });
});
