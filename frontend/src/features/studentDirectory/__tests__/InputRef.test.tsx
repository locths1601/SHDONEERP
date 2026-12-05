import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input, Tabs } from '@/components/common';

const testSchema = z.object({
  firstName: z
    .string({ required_error: 'Tên không được để trống.' })
    .trim()
    .min(1, 'Tên không được để trống.'),
  lastName: z
    .string({ required_error: 'Họ đệm không được để trống.' })
    .trim()
    .min(1, 'Họ đệm không được để trống.'),
});

type FormValues = z.infer<typeof testSchema>;

const TestForm = ({ onSubmitSpy }: { onSubmitSpy: (data: FormValues) => void }) => {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(testSchema),
  });

  return (
    <form noValidate onSubmit={handleSubmit(onSubmitSpy)}>
      <Input
        label="Họ đệm"
        error={errors.lastName?.message}
        placeholder="Nguyễn Văn"
        {...register('lastName')}
      />
      <Input
        label="Tên"
        error={errors.firstName?.message}
        placeholder="An"
        {...register('firstName')}
      />
      <button type="submit">Submit</button>
    </form>
  );
};

describe('Common Input & Tabs — form integration regression tests', () => {
  it('types in common Input and submits successfully with no validation errors', async () => {
    let result: FormValues | null = null;
    render(<TestForm onSubmitSpy={(data) => { result = data; }} />);

    const lastNameInput = screen.getByPlaceholderText('Nguyễn Văn');
    const firstNameInput = screen.getByPlaceholderText('An');

    fireEvent.change(lastNameInput, { target: { value: 'LOC' } });
    fireEvent.change(firstNameInput, { target: { value: 'LE' } });

    fireEvent.click(screen.getByText('Submit'));

    await waitFor(() => {
      expect(result).toEqual({ firstName: 'LE', lastName: 'LOC' });
      expect(screen.queryByText('Required')).toBeNull();
      expect(screen.queryByText('Tên không được để trống.')).toBeNull();
      expect(screen.queryByText('Họ đệm không được để trống.')).toBeNull();
    });
  });

  it('sets aria-invalid="true" on Input when error prop is provided', () => {
    render(<Input label="Họ đệm" error="Họ đệm không được để trống." placeholder="Nguyễn Văn" />);
    const inputEl = screen.getByPlaceholderText('Nguyễn Văn');
    expect(inputEl.getAttribute('aria-invalid')).toBe('true');
  });

  it('clicking Tabs inside a <form> does NOT trigger form submission', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onTabChange = vi.fn();

    render(
      <form onSubmit={onSubmit}>
        <Tabs
          tabs={[
            { id: 'general', label: 'Thông tin chung' },
            { id: 'documents', label: 'Tài liệu đính kèm' },
          ]}
          activeTab="general"
          onChange={onTabChange}
        />
      </form>
    );

    fireEvent.click(screen.getByText('Tài liệu đính kèm'));
    expect(onTabChange).toHaveBeenCalledWith('documents');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
