import { describe, expect, it } from 'vitest';
import { getConfig } from '@testing-library/react';
import { TEST_TIMEOUT_MS, WAIT_BUDGET_MS } from '../testBudgets';

/**
 * E05: test trang nặng đỏ ngẫu nhiên khi máy bận vì mỗi `findBy*` / `waitFor` chỉ được chờ 1 giây (mặc định của
 * Testing Library) trong khi React + jsdom vẽ trang chậm đi nhiều lần. Ngưỡng chờ giờ đặt một chỗ
 * (`src/test/testBudgets.ts`); các guard dưới đây giữ cho nó còn hiệu lực.
 */
const testSources = import.meta.glob<string>('/src/**/*.test.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
const testFiles = Object.entries(testSources).map(([key, source]) => ({ path: key.replace(/^\/src\//, ''), source }));

const THIS_FILE = 'test/guards/testWaitBudget.test.ts';

describe('frontend test wait budget (E05)', () => {
  it('scans the real test files', () => {
    expect(testFiles.length).toBeGreaterThan(100);
  });

  it('findBy*/waitFor of @testing-library/react use the shared budget, below the per-test timeout', () => {
    // @testing-library/react mang bản @testing-library/dom riêng: cấu hình nhầm bản ở gốc node_modules thì đây vẫn là 1000.
    expect(getConfig().asyncUtilTimeout).toBe(WAIT_BUDGET_MS);
    expect(WAIT_BUDGET_MS).toBeLessThan(TEST_TIMEOUT_MS);
  });

  it('no test sets its own wait timeout', () => {
    // `{ timeout: 5000 }` trên từng lời gọi là cách vá cũ: nó để lại các lần chờ khác ở 1 giây.
    const offenders = testFiles
      .filter((file) => file.path !== THIS_FILE && /\btimeout\s*:\s*[\d_]+/.test(file.source))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it('no test imports @testing-library/dom directly (its copy keeps the 1 s default)', () => {
    const offenders = testFiles
      .filter((file) => file.path !== THIS_FILE && /from\s+['"]@testing-library\/dom['"]/.test(file.source))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });
});
