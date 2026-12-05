import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Input } from '../Input';

/**
 * Input từng bỏ qua prop `type` → mọi ô password/number/email hiển thị như text (mật khẩu lộ chữ).
 */
describe('Input type passthrough', () => {
  it('renders password fields masked', () => {
    render(<Input label="Mật khẩu" type="password" value="secret" onChange={() => {}} />);
    expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).type).toBe('password');
  });

  it('toggles between password and text', () => {
    const { rerender } = render(<Input label="Secret" type="password" value="x" onChange={() => {}} />);
    expect((screen.getByLabelText('Secret') as HTMLInputElement).type).toBe('password');
    rerender(<Input label="Secret" type="text" value="x" onChange={() => {}} />);
    expect((screen.getByLabelText('Secret') as HTMLInputElement).type).toBe('text');
  });

  it.each(['email', 'url', 'search', 'time', 'tel'])('passes type=%s to the DOM input', (type) => {
    render(<Input label="Field" type={type} defaultValue="" />);
    expect((screen.getByLabelText('Field') as HTMLInputElement).type).toBe(type);
  });

  it('defaults to text when no type is given', () => {
    render(<Input label="Tên" defaultValue="" />);
    expect((screen.getByLabelText('Tên') as HTMLInputElement).type).toBe('text');
  });

  it('number inputs default to step="any" so decimals do not block form submit', () => {
    render(<Input label="Số tiền" type="number" defaultValue="1.5" />);
    const input = screen.getByLabelText('Số tiền') as HTMLInputElement;
    expect(input.type).toBe('number');
    expect(input.step).toBe('any');
    expect(input.validity.stepMismatch).toBe(false);
  });

  it('keeps an explicit step and min/max', () => {
    render(<Input label="Giờ" type="number" step="0.5" min={0} max={24} defaultValue="1" />);
    const input = screen.getByLabelText('Giờ') as HTMLInputElement;
    expect(input.step).toBe('0.5');
    expect(input.min).toBe('0');
    expect(input.max).toBe('24');
  });

  it('number inputs blur on wheel instead of changing value; custom onWheel wins', () => {
    const { unmount } = render(<Input label="N" type="number" defaultValue="5" />);
    const input = screen.getByLabelText('N') as HTMLInputElement;
    input.focus();
    expect(document.activeElement).toBe(input);
    fireEvent.wheel(input);
    expect(document.activeElement).not.toBe(input);
    unmount();

    const onWheel = vi.fn();
    render(<Input label="M" type="number" defaultValue="5" onWheel={onWheel} />);
    fireEvent.wheel(screen.getByLabelText('M'));
    expect(onWheel).toHaveBeenCalledTimes(1);
  });

  it('date types still render the DatePicker (no native date input)', () => {
    render(<Input label="Ngày" type="date" value="2026-11-15" onChange={() => {}} />);
    expect((screen.getByRole('textbox') as HTMLInputElement).type).toBe('text');
  });
});
