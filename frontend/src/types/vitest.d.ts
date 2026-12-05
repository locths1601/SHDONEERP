/**
 * Khai báo global matcher của `@testing-library/jest-dom` cho Vitest.
 *
 * `@testing-library/jest-dom` không tự khai báo type matcher vào `expect` của
 * Vitest nếu chưa import side-effect `vitest`. File này đảm bảo các test dùng
 * `toBeInTheDocument`, `toHaveTextContent`, ... đều được type-check đúng.
 */
import '@testing-library/jest-dom/vitest';
