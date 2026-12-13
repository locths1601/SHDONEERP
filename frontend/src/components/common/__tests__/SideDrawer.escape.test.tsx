import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Modal } from '../Modal';
import { SideDrawer } from '../SideDrawer';

/**
 * Lỗi (EO-04, 13/12/2026): mở Modal từ trong SideDrawer (hộp thoại "Phân công" trên chi tiết văn bản đến), bấm Esc
 * thì ngăn kéo đóng luôn và Modal mất theo, phần đang nhập biến mất. Radix Sheet nghe Esc ở pha capture trên document,
 * chạy trước Modal (không phải lớp Radix) nằm bên trong nó. Esc phải chỉ đóng lớp trên cùng: Modal.
 */
function Harness() {
  const [drawer, setDrawer] = useState(true);
  const [modal, setModal] = useState(false);
  return (
    <TooltipProvider>
      <SideDrawer isOpen={drawer} onClose={() => setDrawer(false)} title="Chi tiết">
        <button type="button" onClick={() => setModal(true)}>Mở hộp thoại</button>
        <Modal isOpen={modal} onClose={() => setModal(false)} title="Phân công">
          <input aria-label="Ô trong hộp thoại" />
        </Modal>
      </SideDrawer>
    </TooltipProvider>
  );
}

const escape = (target: Element) => fireEvent.keyDown(target, { key: 'Escape', code: 'Escape' });

describe('SideDrawer + Modal bên trong: Esc', () => {
  it('Esc khi Modal đang mở chỉ đóng Modal, ngăn kéo vẫn mở', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở hộp thoại' }));
    const input = screen.getByLabelText('Ô trong hộp thoại');
    input.focus();

    escape(input);

    expect(screen.queryByText('Phân công')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở hộp thoại' })).toBeInTheDocument();
  });

  it('không có Modal thì Esc vẫn đóng ngăn kéo như trước', () => {
    render(<Harness />);
    escape(screen.getByRole('button', { name: 'Mở hộp thoại' }));
    expect(screen.queryByRole('button', { name: 'Mở hộp thoại' })).not.toBeInTheDocument();
  });
});
