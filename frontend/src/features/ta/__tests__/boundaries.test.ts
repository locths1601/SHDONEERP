import { describe, expect, it } from 'vitest';

/**
 * Ranh giới giữa các khu vực của module chấm công (thay cho luật lint — repo chưa có ESLint):
 *
 *   features/ta/
 *     shared/        dùng chung — KHÔNG import khu vực nào
 *     <khu vực>/     setup, schedule, logs… — chỉ import: file của chính mình, `shared` (qua shared/index.ts),
 *                    và phần công khai của khu vực khác (qua <khu vực khác>/index.ts)
 *     index.ts, registry.ts, types.ts, __tests__/   lớp ghép nối của feature — không khu vực nào import ngược lên
 *
 * Nhờ vậy mỗi lane chỉ sửa thư mục của mình; đổi file nội bộ của một khu vực không làm gãy khu vực khác.
 */
const sources = import.meta.glob<string>('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

const SPECIFIER = /\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s+['"]([^'"]+)['"]|\bvi\.mock\(\s*['"]([^'"]+)['"]/g;
const TA_ALIAS = '@/features/ta';

/** Đường dẫn chuẩn hoá tính từ `features/ta/` (vd. 'setup/hooks/useTaSetup.ts'). */
const fromTaRoot = (globKey: string): string => (globKey.startsWith('./') ? `__tests__/${globKey.slice(2)}` : globKey.replace(/^\.\.\//, ''));

/** Đích của một import tính từ `features/ta/`; null = ngoài module TA (thư viện, `@/components`…). */
const resolveInTa = (file: string, specifier: string): string | null => {
  if (specifier === TA_ALIAS) return '';
  if (specifier.startsWith(`${TA_ALIAS}/`)) return specifier.slice(TA_ALIAS.length + 1);
  if (!specifier.startsWith('.')) return null;
  const parts = file.split('/').slice(0, -1);
  for (const segment of specifier.split('/')) {
    if (segment === '.' || segment === '') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(segment);
  }
  return parts.join('/');
};

const files = Object.entries(sources).map(([key, source]) => ({ file: fromTaRoot(key), source }));

/** Lớp ghép nối = file nằm ngay dưới features/ta (index, registry, types…) + `__tests__` của feature. */
const ROOT_LAYER = new Set(['', '__tests__', ...files.filter((f) => !f.file.includes('/')).map((f) => f.file.replace(/\.tsx?$/, ''))]);

/** Khu vực (thư mục cấp một, kể cả `shared`) chứa một file / là đích của một import; null = lớp ghép nối. */
const areaOf = (path: string): string | null => {
  const first = path.split('/')[0].replace(/\.tsx?$/, '');
  return ROOT_LAYER.has(first) ? null : first;
};

const violations = (rule: (from: { file: string; area: string }, target: string) => string | null): string[] =>
  files.flatMap(({ file, source }) => {
    const area = areaOf(file);
    if (!area) return [];
    return [...source.matchAll(SPECIFIER)].flatMap((m) => {
      const specifier = m[1] ?? m[2] ?? m[3] ?? m[4];
      const target = resolveInTa(file, specifier);
      if (target === null) return [];
      const problem = rule({ file, area }, target);
      return problem ? [`${file} → '${specifier}': ${problem}`] : [];
    });
  });

describe('ranh giới khu vực trong features/ta', () => {
  it('quét được mã nguồn của module (shared + ít nhất hai khu vực)', () => {
    const areas = new Set(files.map((f) => areaOf(f.file)).filter(Boolean));
    expect([...areas]).toEqual(expect.arrayContaining(['shared', 'setup', 'schedule']));
    expect(files.length).toBeGreaterThan(50);
  });

  it('shared không import khu vực nào và không import lớp ghép nối của feature', () => {
    expect(
      violations(({ area }, target) => (area === 'shared' && areaOf(target) !== 'shared' ? 'shared chỉ được import trong shared/' : null))
    ).toEqual([]);
  });

  it('khu vực chỉ import shared và khu vực khác qua index.ts của thư mục đó (không import sâu)', () => {
    expect(
      violations(({ area }, target) => {
        const targetArea = areaOf(target);
        if (targetArea === null || targetArea === area) return null;
        return target === targetArea || target === `${targetArea}/index` ? null : `import qua '${targetArea}' (index.ts), không import file nội bộ`;
      })
    ).toEqual([]);
  });

  it('khu vực không import ngược lên lớp ghép nối (index.ts, registry.ts, types.ts của feature)', () => {
    expect(
      violations(({ area }, target) => (area !== 'shared' && areaOf(target) === null ? 'khu vực không import lớp ghép nối của feature' : null))
    ).toEqual([]);
  });

  it('mỗi khu vực có index.ts (phần công khai); khu vực có màn hình thì đăng ký bằng area.ts', () => {
    const present = new Set(files.map((f) => f.file));
    const areas = [...new Set(files.map((f) => areaOf(f.file)).filter((a): a is string => Boolean(a)))];
    expect(areas.filter((a) => !present.has(`${a}/index.ts`))).toEqual([]);
    const withPages = areas.filter((a) => files.some((f) => f.file.startsWith(`${a}/pages/`)));
    expect(withPages.filter((a) => !present.has(`${a}/area.ts`) && !present.has(`${a}/area.tsx`))).toEqual([]);
  });
});
