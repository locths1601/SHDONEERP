import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render as rtlRender, screen, fireEvent, act } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Modal } from '../Modal';

const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: TooltipProvider });

/**
 * Modal dùng chung từng không khóa focus và không trả focus khi đóng (bàn phím Tab chạy ra trang nền).
 */
function pressTab(shift = false) {
  // jsdom không tự di chuyển focus theo Tab: mô phỏng hành vi mặc định của trình duyệt khi handler không chặn.
  const active = document.activeElement as HTMLElement | null;
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true });
  (active ?? document.body).dispatchEvent(event);
  if (event.defaultPrevented) return;
  const all = Array.from(
    document.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
  );
  const idx = active ? all.indexOf(active) : -1;
  const next = shift ? all[idx - 1] : all[idx + 1];
  next?.focus();
}

function Harness({ withNested = false }: { withNested?: boolean }) {
  const [open, setOpen] = useState(false);
  const [nested, setNested] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Mở modal
      </button>
      <button type="button">Nút nền</button>
      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Hộp thoại A"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)}>
              Hủy A
            </button>
            {withNested && (
              <button type="button" onClick={() => setNested(true)}>
                Mở modal B
              </button>
            )}
          </>
        }
      >
        <input aria-label="Ô A" />
      </Modal>
      {withNested && (
        <Modal isOpen={nested} onClose={() => setNested(false)} title="Hộp thoại B" portal>
          <input aria-label="Ô B1" />
          <input aria-label="Ô B2" />
        </Modal>
      )}
    </div>
  );
}

describe('Modal focus management', () => {
  it('exposes dialog semantics labelled by the title', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Mở modal'));
    const dialog = screen.getByRole('dialog', { name: 'Hộp thoại A' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('moves focus into the dialog on open', () => {
    render(<Harness />);
    const trigger = screen.getByText('Mở modal');
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('keeps an autoFocus child focused instead of stealing focus', () => {
    render(
      <Modal isOpen onClose={() => {}} title="T">
        <input aria-label="Tự focus" autoFocus />
      </Modal>,
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Tự focus'));
  });

  it('cycles Tab and Shift+Tab within the dialog', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Mở modal'));
    const dialog = screen.getByRole('dialog');
    const closeBtn = screen.getByRole('button', { name: 'Đóng (Esc)' });
    const cancel = screen.getByText('Hủy A');

    cancel.focus();
    pressTab();
    expect(document.activeElement).toBe(closeBtn);

    pressTab(true);
    expect(document.activeElement).toBe(cancel);

    // Từ chính khung dialog (focus ban đầu) Shift+Tab vòng về phần tử cuối.
    dialog.focus();
    pressTab(true);
    expect(document.activeElement).toBe(cancel);

    // Tab nhiều lần không bao giờ ra ngoài dialog.
    for (let i = 0; i < 6; i += 1) {
      pressTab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('restores focus to the trigger on close (Esc and button)', () => {
    render(<Harness />);
    const trigger = screen.getByText('Mở modal');
    trigger.focus();
    fireEvent.click(trigger);
    expect(document.activeElement).not.toBe(trigger);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByText('Hủy A'));
    expect(document.activeElement).toBe(trigger);
  });

  it('traps only the top layer when modals are stacked, Esc closes top only', () => {
    render(<Harness withNested />);
    fireEvent.click(screen.getByText('Mở modal'));
    const openB = screen.getByText('Mở modal B');
    openB.focus();
    fireEvent.click(openB);

    const dialogB = screen.getByRole('dialog', { name: 'Hộp thoại B' });
    expect(dialogB.contains(document.activeElement)).toBe(true);

    screen.getByLabelText('Ô B2').focus();
    pressTab();
    expect(dialogB.contains(document.activeElement)).toBe(true);
    pressTab();
    pressTab();
    expect(dialogB.contains(document.activeElement)).toBe(true);

    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByRole('dialog', { name: 'Hộp thoại B' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Hộp thoại A' })).toBeInTheDocument();
    expect(document.activeElement).toBe(openB);

    // Modal A trở lại là lớp trên cùng và giữ Tab trong nó.
    const dialogA = screen.getByRole('dialog', { name: 'Hộp thoại A' });
    for (let i = 0; i < 5; i += 1) {
      pressTab();
      expect(dialogA.contains(document.activeElement)).toBe(true);
    }
  });

  it('does not hijack Tab while a ConfirmDialog (dirty check) is stacked on top', async () => {
    render(
      <Modal isOpen isDirty onClose={() => {}} title="Biểu mẫu">
        <input aria-label="Trường" />
      </Modal>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    const alert = await screen.findByRole('alertdialog');
    const keep = screen.getByText('Tiếp tục chỉnh sửa');
    keep.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    keep.dispatchEvent(event);
    // Modal không kéo focus về dialog của nó khi focus đang ở lớp xác nhận.
    expect(alert.contains(document.activeElement)).toBe(true);
  });
});
