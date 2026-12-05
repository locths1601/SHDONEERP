import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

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
    // Nhiều agent chạy test song song trên cùng một máy: các test trang nặng (bình thường 1–3 giây) vượt ngưỡng
    // mặc định 5 giây khi CPU bị tranh chấp và đỏ ngẫu nhiên. Test treo thật vẫn đỏ sau 20 giây.
    testTimeout: 20_000,
  },
});
