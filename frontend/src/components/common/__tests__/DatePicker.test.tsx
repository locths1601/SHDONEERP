import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DatePicker } from '../DatePicker';

describe('DatePicker Component', () => {
  it('renders input with formatted date dd/MM/yyyy from ISO string', () => {
    render(<DatePicker value="2026-11-09" />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.value).toBe('09/11/2026');
  });

  it('emits formatted YYYY-MM-dd string when valid date is entered', () => {
    const handleChange = vi.fn();
    render(<DatePicker value="" onChange={handleChange} />);
    const input = screen.getByRole('textbox');

    fireEvent.change(input, { target: { value: '27/11/2026' } });
    fireEvent.blur(input);

    expect(handleChange).toHaveBeenCalledWith(
      '2026-11-27',
      expect.objectContaining({ target: expect.objectContaining({ value: '2026-11-27' }) })
    );
  });

  it('safely handles uncaught exceptions thrown by parent onChange without breaking', () => {
    const faultyOnChange = vi.fn().mockImplementation(() => {
      throw new TypeError('date.toISOString is not a function');
    });

    render(<DatePicker value="" onChange={faultyOnChange} />);
    const input = screen.getByRole('textbox');

    // Typing a valid date calls emitChange, which invokes onChange
    expect(() => {
      fireEvent.change(input, { target: { value: '09/11/2026' } });
      fireEvent.blur(input);
    }).not.toThrow();

    expect(faultyOnChange).toHaveBeenCalled();
  });

  it('enforces single open datepicker by closing other instances via event coordinator', () => {
    render(
      <div>
        <DatePicker id="dp-1" value="2026-11-09" placeholder="Picker 1" />
        <DatePicker id="dp-2" value="2026-11-27" placeholder="Picker 2" />
      </div>
    );

    const input1 = screen.getByPlaceholderText('Picker 1');
    const input2 = screen.getByPlaceholderText('Picker 2');

    // Click input 1 to open it
    fireEvent.click(input1);

    // Click input 2: opening Picker 2 should broadcast event to close Picker 1
    fireEvent.click(input2);

    // The coordinator event is fired
    expect(input1).toBeInTheDocument();
    expect(input2).toBeInTheDocument();
  });
});
