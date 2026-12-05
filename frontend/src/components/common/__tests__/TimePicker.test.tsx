import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TimePicker } from '../TimePicker';
import { CONTROL_HEIGHT, CONTROL_RADIUS, CONTROL_TEXT, type ControlSize } from '@/lib/controlSize';

/**
 * Rule 20 mục 4: ô giờ cùng chiều cao với ô nhập / nút cùng cỡ. TimePicker từng tự đặt h-8/h-9/h-10 trên ô chữ bên trong
 * (khung ngoài cao hơn nút cạnh nó: 34px so với 30px) và bo `rounded-lg`.
 */
const classesOf = (s: string) => s.split(/\s+/).filter(Boolean);

describe('TimePicker follows controlSize', () => {
  it.each<Exclude<ControlSize, 'xs'>>(['sm', 'md', 'lg'])('size=%s: frame uses CONTROL_HEIGHT and CONTROL_RADIUS, text uses CONTROL_TEXT', (size) => {
    render(<TimePicker id="tp" value="08:00" size={size} />);
    const input = screen.getByDisplayValue('08:00');
    const frame = input.parentElement as HTMLElement;
    for (const c of classesOf(CONTROL_HEIGHT[size])) expect(frame).toHaveClass(c);
    expect(frame).toHaveClass(CONTROL_RADIUS);
    expect(frame).not.toHaveClass('rounded-lg');
    for (const c of classesOf(CONTROL_TEXT[size])) expect(input).toHaveClass(c);
    expect(input.className).not.toMatch(/\bh-(8|9|10)\b/);
  });

  it('defaults to md (30px)', () => {
    render(<TimePicker id="tp" value="08:00" />);
    const frame = screen.getByDisplayValue('08:00').parentElement as HTMLElement;
    for (const c of classesOf(CONTROL_HEIGHT.md)) expect(frame).toHaveClass(c);
  });
});
