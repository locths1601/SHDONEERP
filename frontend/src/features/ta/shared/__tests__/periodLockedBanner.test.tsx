import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TaMutationBanner } from '..';

/** T31 — mọi đường ghi của TA trả TA_PERIOD_LOCKED khi chạm ngày của kỳ đã khóa; banner lưu trong ngăn kéo báo rõ điều đó. */
describe('TaMutationBanner — kỳ công đã khóa', () => {
  it('hiện tiêu đề "Kỳ công đã khóa" kèm thông điệp nêu kỳ của máy chủ và mã tra cứu', () => {
    render(
      <TaMutationBanner
        error={{ status: 400, code: 'TA_PERIOD_LOCKED', message: 'Kỳ công 2026-11 (01/11/2026 – 30/11/2026) đã khóa nên không thay đổi được dữ liệu trong kỳ.', traceId: 't-31' }}
      />
    );

    const banner = screen.getByTestId('ta-period-locked-banner');
    expect(banner).toHaveAttribute('role', 'alert');
    expect(banner).toHaveTextContent('Kỳ công đã khóa');
    expect(banner).toHaveTextContent('Kỳ công 2026-11 (01/11/2026 – 30/11/2026) đã khóa');
    expect(banner).toHaveTextContent('t-31');
  });

  it('máy chủ không gửi thông điệp thì vẫn có câu hướng dẫn mở lại kỳ', () => {
    render(<TaMutationBanner error={{ code: 'TA_PERIOD_LOCKED' }} />);

    expect(screen.getByTestId('ta-period-locked-banner')).toHaveTextContent('phải mở lại kỳ trước');
  });

  it('lỗi khác không dùng banner khóa kỳ', () => {
    render(<TaMutationBanner error={{ status: 400, code: 'SCHEDULE_OVERLAP', message: 'Trùng khoảng hiệu lực.' }} />);

    expect(screen.queryByTestId('ta-period-locked-banner')).toBeNull();
    expect(screen.getByText(/Trùng khoảng hiệu lực/)).toBeInTheDocument();
  });
});
