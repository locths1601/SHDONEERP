import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ComingSoonPage } from '../ComingSoonPage';

describe('ComingSoonPage', () => {
  it('chỉ báo "Sắp ra mắt" dưới tiêu đề chức năng, không hiện dữ liệu', () => {
    render(
      <MemoryRouter>
        <ComingSoonPage title="Thu nhập của tôi" section="Lương & phúc lợi" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Thu nhập của tôi' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sắp ra mắt' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
