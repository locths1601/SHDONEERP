/**
 * Thời gian chờ của unit test frontend — một chỗ duy nhất (E05).
 *
 * Hai ngưỡng này chỉ để biến một test TREO thành test ĐỎ; chúng không đo tốc độ. Mọi API trong test đều là mock
 * trả về ngay, nên một `findBy*` / `waitFor` chỉ chờ React + jsdom vẽ xong trang — việc tốn CPU, kéo dài gấp nhiều
 * lần khi nhiều agent cùng chạy test trên một máy. Không test nào chờ một `findBy*` thất bại, nên ngưỡng rộng
 * không làm chậm lượt chạy xanh; chỉ test đỏ thật mới báo lỗi muộn hơn.
 *
 * Số đo ngày 05/12/2026 (máy 12 luồng, có agent khác đang chạy) — chi tiết trong ticket E05:
 * - Hai lượt `vitest run` toàn bộ cùng lúc (~345 giây/lượt): 17 lần chờ quá 1 giây (mặc định cũ của Testing
 *   Library), lâu nhất 5,6 giây. Dưới tải nặng hơn, mặc định 1 giây làm đỏ `GradeScalesPage` với
 *   "Unable to find role=…" sau ~1,5 giây, trong khi `testTimeout` 20 giây không hề bị chạm.
 * - Hai lượt cùng lúc + 24 luồng đốt CPU (~1030 giây/lượt, nặng hơn lượt 974 giây ghi trong wiki): test dài nhất
 *   12,0 giây. Một lần chờ không thể dài hơn cả test chứa nó, nên 15 giây phủ mọi lần chờ đã đo.
 */

/** Ngưỡng của mỗi `findBy*` / `waitFor` (Testing Library `asyncUtilTimeout`). Không ghi đè từng lời gọi. */
export const WAIT_BUDGET_MS = 15_000;

/**
 * Ngưỡng của cả một test (vitest `testTimeout`): test dài nhất đo được dưới tải nặng nhất là 12,0 giây. Lớn hơn
 * {@link WAIT_BUDGET_MS} để phần tử không bao giờ hiện báo lỗi cụ thể "Unable to find …" thay vì "Test timed out".
 */
export const TEST_TIMEOUT_MS = 20_000;
