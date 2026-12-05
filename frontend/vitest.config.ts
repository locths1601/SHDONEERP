import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import { TEST_TIMEOUT_MS } from './src/test/testBudgets';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    // Component test cần DOM (render của @testing-library/react).
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Ngưỡng cả test; ngưỡng từng findBy*/waitFor đặt trong src/test/setup.ts. Lý do và số đo: src/test/testBudgets.ts.
    testTimeout: TEST_TIMEOUT_MS,
  },
});
