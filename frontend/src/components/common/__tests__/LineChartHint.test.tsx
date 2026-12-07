import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LineChart } from '../LineChart';

const series = [{ key: 'a', label: 'Học viên', color: '#257de0', values: [1, 2, 3] }];

describe('LineChart — gợi ý "bấm để xem chi tiết" (Rule 25 §6)', () => {
  it('không hiện câu gợi ý tĩnh thành dòng chữ, chỉ để cho trình đọc màn hình', () => {
    render(<LineChart labels={['T1', 'T2', 'T3']} series={series} onPointClick={() => {}} />);
    const hint = screen.getByText('Bấm vào một điểm để xem chi tiết');
    expect(hint).toHaveClass('sr-only');
  });

  it('biểu đồ không bấm được thì không có câu gợi ý', () => {
    render(<LineChart labels={['T1', 'T2', 'T3']} series={series} />);
    expect(screen.queryByText('Bấm vào một điểm để xem chi tiết')).not.toBeInTheDocument();
  });
});
