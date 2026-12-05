import { describe, expect, it } from 'vitest';
import { computeViewportFitHeight, resolveViewportFit } from '../useViewportFitHeight';

/**
 * Lỗi gốc (05/12/2026, màn Hồ sơ du học 360°): khung lưới đặt `max-h-[calc(100dvh-215px)]`
 * trong khi header + toolbar thật chỉ cao ~185px → dư ~100px trống dưới chân bảng ở màn
 * 1920×910. Chiều cao phải bằng đúng chỗ còn lại, tính từ vị trí đo được.
 */
describe('computeViewportFitHeight', () => {
  const base = { stickyHeaderHeight: 56, minHeight: 360 };

  it('lấp đúng phần màn hình còn lại dưới khung — không chừa khoảng trống', () => {
    // 1920×910: khung bắt đầu ở 108px, main đệm đáy 16px.
    const h = computeViewportFitHeight({ ...base, viewportHeight: 910, documentTop: 108, bottomGap: 16 });
    expect(108 + h + 16).toBe(910);
  });

  it('chừa đúng chỗ cho thanh phân trang / chân bảng đứng sau khung', () => {
    const h = computeViewportFitHeight({ ...base, viewportHeight: 800, documentTop: 88, bottomGap: 8 + 40 });
    expect(h).toBe(800 - 88 - 48);
  });

  it('màn thấp: không đủ chỗ thì cao một màn trừ header dính (cuộn tới lưới là lấp đầy)', () => {
    const h = computeViewportFitHeight({
      viewportHeight: 540,
      documentTop: 420,
      bottomGap: 8,
      stickyHeaderHeight: 48,
      minHeight: 240,
    });
    expect(h).toBe(540 - 48 - 8);
  });

  it('không bao giờ thấp hơn chiều cao tối thiểu', () => {
    const h = computeViewportFitHeight({
      viewportHeight: 300,
      documentTop: 250,
      bottomGap: 8,
      stickyHeaderHeight: 200,
      minHeight: 240,
    });
    expect(h).toBe(240);
  });

  it('vùng chính của trang: báo kéo cao tới đáy (chân bảng dính đáy kể cả khi ít dòng)', () => {
    const fit = resolveViewportFit({ ...base, viewportHeight: 910, documentTop: 108, bottomGap: 16 });
    expect(fit).toEqual({ px: 786, fillsScreen: true });
  });

  it('khung nằm sâu dưới khối khác: chỉ giới hạn tối đa, không kéo giãn', () => {
    const fit = resolveViewportFit({ ...base, viewportHeight: 910, documentTop: 700, bottomGap: 16 });
    expect(fit.fillsScreen).toBe(false);
  });
});
