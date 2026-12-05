import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useUrlQueryState, useUrlState } from '../useUrlState';

const wrapper = (initial: string) => ({ children }: { children: React.ReactNode }) => (
  <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>
);

describe('useUrlState / useUrlQueryState', () => {
  it('đọc giá trị sẵn có trên URL (quay lại từ hồ sơ vẫn giữ bộ lọc)', () => {
    const { result } = renderHook(() => useUrlState('le'), { wrapper: wrapper('/hrm/contracts?le=abc') });
    expect(result.current[0]).toBe('abc');
  });

  it('giá trị bằng mặc định thì xoá khỏi URL', () => {
    const { result } = renderHook(() => { const s = useUrlState('chip', 'all'); return { s, loc: useLocation() }; }, { wrapper: wrapper('/x?chip=leaving') });
    act(() => result.current.s[1]('all'));
    expect(result.current.loc.search).toBe('');
  });

  it('hai lần ghi liên tiếp trong cùng một thao tác không xoá mất nhau (chip + bộ lọc)', () => {
    type Q = { page?: number; status?: string };
    const defaults: Q = { page: 1 };
    const { result } = renderHook(() => {
      const chip = useUrlState('chip', 'all');
      const q = useUrlQueryState<Q>(defaults, {}, ['status']);
      return { chip, q, loc: useLocation() };
    }, { wrapper: wrapper('/x?page=4') });
    act(() => {
      result.current.chip[1]('probation');
      result.current.q[1]((prev) => ({ ...prev, status: undefined, page: 1 }));
    });
    const p = new URLSearchParams(result.current.loc.search);
    expect(p.get('chip')).toBe('probation');
    expect(p.get('page')).toBeNull();
  });

  it('object truy vấn: số / boolean đúng kiểu, mặc định không ghi lên URL', () => {
    type Q = { page?: number; pageSize?: number; isSalesman?: boolean; status?: string };
    const defaults: Q = { page: 1, pageSize: 25 };
    const kinds = { isSalesman: 'boolean' } as const;
    const { result } = renderHook(() => { const s = useUrlQueryState<Q>(defaults, kinds, ['status']); return { s, loc: useLocation() }; },
      { wrapper: wrapper('/x?page=3&isSalesman=true') });
    expect(result.current.s[0]).toEqual({ page: 3, pageSize: 25, isSalesman: true });
    act(() => result.current.s[1]((q) => ({ ...q, page: 1, status: 'Active' })));
    const p = new URLSearchParams(result.current.loc.search);
    expect(p.get('page')).toBeNull();
    expect(p.get('status')).toBe('Active');
    expect(p.get('isSalesman')).toBe('true');
  });
});
