/**
 * Setup chung cho test Vitest.
 *
 * - Nạp matcher của `@testing-library/jest-dom` (toBeInTheDocument, ...).
 * - Dọn DOM giữa các test để tránh rò rỉ trạng thái.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
