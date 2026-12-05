import { describe, expect, it, vi, beforeEach } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { EmployeeNameTag } from '../EmployeeNameTag';
import { contactCardService, formatPhone } from '../contactCard';

const wrap = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

describe('EmployeeNameTag', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('hiện tên + mã NV; chỉ gọi API khi mở thẻ; có mail / gọi / Teams; không kích hoạt click của dòng', async () => {
    const get = vi.spyOn(contactCardService, 'get').mockResolvedValue({
      employeeId: 'e1', employeeCode: 'SHD260014', fullName: 'Thử Hoàng Đức Bình', positionName: 'Nhân viên', departmentName: 'Marketing',
      legalEntityName: 'SHD EDU', workEmail: 'binh@shd.vn', workPhone: '0912345678', employeeStatus: 'Active', isAccountOnly: false,
    });
    const rowClick = vi.fn();
    wrap(<div onClick={rowClick}><EmployeeNameTag employeeId="e1" name="Thử Hoàng Đức Bình" code="SHD260014" /></div>);

    expect(screen.getByText('Thử Hoàng Đức Bình')).toBeTruthy();
    expect(screen.getByText('SHD260014')).toBeTruthy();
    expect(get).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Liên hệ nhanh với Thử Hoàng Đức Bình/ }));
    await waitFor(() => expect(screen.getByText('binh@shd.vn')).toBeTruthy());
    expect(get).toHaveBeenCalledWith({ employeeId: 'e1' });
    expect(rowClick).not.toHaveBeenCalled();

    expect(screen.getByRole('link', { name: /Gửi mail/ }).getAttribute('href')).toBe('mailto:binh@shd.vn');
    expect(screen.getByRole('link', { name: /Gọi/ }).getAttribute('href')).toBe('tel:0912345678');
    expect(screen.getByRole('link', { name: /Chat Teams/ }).getAttribute('href')).toContain('users=binh%40shd.vn');
    expect(screen.getByText('0912 345 678')).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: /Gửi mail/ }));
    expect(rowClick).not.toHaveBeenCalled();
  });

  it('chưa có SĐT công việc → báo rõ, không có nút gọi', async () => {
    vi.spyOn(contactCardService, 'get').mockResolvedValue({
      employeeId: 'e2', employeeCode: 'SHD1', fullName: 'A', workEmail: 'a@shd.vn', workPhone: null, isAccountOnly: false,
    });
    wrap(<EmployeeNameTag employeeId="e2" name="A" code="SHD1" />);
    fireEvent.click(screen.getByRole('button', { name: /Liên hệ nhanh/ }));
    await waitFor(() => expect(screen.getByText('Chưa có SĐT công việc')).toBeTruthy());
    expect(screen.queryByRole('link', { name: /Gọi/ })).toBeNull();
  });

  it('không có employeeId / userId → không có nút liên hệ', () => {
    wrap(<EmployeeNameTag name="B" code="SHD2" />);
    expect(screen.queryByRole('button', { name: /Liên hệ nhanh/ })).toBeNull();
  });
});

describe('formatPhone', () => {
  it.each([
    ['0912345678', '0912 345 678'],
    ['+84912345678', '+84 912 345 678'],
    ['02838234567', '02838234567'],
    [null, ''],
  ])('%s → %s', (input, out) => expect(formatPhone(input)).toBe(out));
});
