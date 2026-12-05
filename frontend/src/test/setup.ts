/**
 * Setup chung cho test Vitest.
 *
 * - Nạp matcher của `@testing-library/jest-dom` (toBeInTheDocument, ...).
 * - Dọn DOM giữa các test để tránh rò rỉ trạng thái.
 * - Ngưỡng chờ của `findBy*` / `waitFor`: xem `testBudgets.ts`. Phải cấu hình qua `@testing-library/react`:
 *   gói này mang bản `@testing-library/dom` riêng của nó, `configure` của gói `@testing-library/dom` ở gốc
 *   node_modules không có tác dụng với `screen` / `waitFor` mà test dùng.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { WAIT_BUDGET_MS } from './testBudgets';

configure({ asyncUtilTimeout: WAIT_BUDGET_MS });

afterEach(() => {
  cleanup();
});
