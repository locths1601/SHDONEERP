import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NotificationRow } from '../components/NotificationUi';
import type { NotificationItemDto } from '../types';

const item = (title: string): NotificationItemDto => ({
  id: 'n1',
  eventCode: 'NTF-CRM-01',
  module: 'CRM',
  title,
  body: 'Nội dung',
  severity: 'Warning',
  isRead: false,
  isArchived: false,
  createdAtUtc: new Date().toISOString(),
});

describe('NotificationRow — leo thang', () => {
  it('hiện huy hiệu "Leo thang" và bỏ tiền tố khỏi tiêu đề hiển thị', () => {
    render(<NotificationRow item={item('Leo thang: Lead ABC quá hạn')} onOpen={() => undefined} />);
    expect(screen.getByText('Leo thang')).toBeInTheDocument();
    expect(screen.getByText('Lead ABC quá hạn')).toBeInTheDocument();
    // Tên truy cập vẫn giữ nguyên tiêu đề gốc.
    expect(screen.getByRole('button', { name: /Leo thang: Lead ABC quá hạn/ })).toBeInTheDocument();
  });

  it('thông báo thường không có huy hiệu', () => {
    render(<NotificationRow item={item('Lead ABC quá hạn')} onOpen={() => undefined} />);
    expect(screen.queryByText('Leo thang')).toBeNull();
  });
});
