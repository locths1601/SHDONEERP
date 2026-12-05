import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { enterToNext } from '../enterToNext';

describe('enterToNext (UX-06)', () => {
  it('Enter chuyển sang ô kế tiếp, bỏ qua ô ẩn / chỉ đọc, không đụng ô nhiều dòng', () => {
    render(
      <div onKeyDown={enterToNext}>
        <input aria-label="ho" />
        <input aria-label="an" style={{ display: 'none' }} />
        <input aria-label="chi-doc" readOnly />
        <input aria-label="ten" />
        <textarea aria-label="ghi-chu" />
        <button aria-haspopup="dialog">Chọn</button>
      </div>
    );
    const ho = screen.getByLabelText('ho');
    ho.focus();
    fireEvent.keyDown(ho, { key: 'Enter' });
    expect(document.activeElement).toBe(screen.getByLabelText('ten'));

    fireEvent.keyDown(screen.getByLabelText('ten'), { key: 'Enter' });
    expect(document.activeElement).toBe(screen.getByLabelText('ghi-chu'));

    const note = screen.getByLabelText('ghi-chu');
    fireEvent.keyDown(note, { key: 'Enter' });
    expect(document.activeElement).toBe(note);
  });

  it('Shift+Enter và vùng data-enter-stop giữ nguyên', () => {
    render(
      <div onKeyDown={enterToNext}>
        <input aria-label="a" />
        <div data-enter-stop>
          <input aria-label="b" />
        </div>
        <input aria-label="c" />
      </div>
    );
    const a = screen.getByLabelText('a');
    a.focus();
    fireEvent.keyDown(a, { key: 'Enter', shiftKey: true });
    expect(document.activeElement).toBe(a);
    const b = screen.getByLabelText('b');
    b.focus();
    fireEvent.keyDown(b, { key: 'Enter' });
    expect(document.activeElement).toBe(b);
  });
});
