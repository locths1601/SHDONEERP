import { describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/apiClient';
import { taScheduleService } from '../services/taScheduleService';
import type { TaRosterDay, TaRosterRow } from '../types';
import {
  cellKey,
  describeGridAddResult,
  dropEdits,
  gridEntryIdChunks,
  gridRangeError,
  gridQuickRanges,
  mergeGridBase,
  mergeGridMembers,
  pruneEdits,
  shiftGridRange,
  toGridMember,
  type GridEntryMember,
} from '../utils/gridEntry';

/** T40 — đổi khoảng ngày, thêm / bớt nhân viên ngay trong lưới nhập đổi ca: phần logic thuần. */

const member = (employeeId: string, employeeCode = employeeId.toUpperCase()): GridEntryMember => ({
  employeeId,
  employeeCode,
  employeeName: `Tên ${employeeCode}`,
  legalEntityId: 'le1',
});

const day = (workDate: string, code: string | null): TaRosterDay => ({
  workDate: `${workDate}T00:00:00`,
  isoDayOfWeek: 1,
  hasEmployment: true,
  source: code ? 'OrgUnit' : 'None',
  requiredOneShift: true,
  requiredMinutes: 0,
  dailyPatternCode: code,
  isCompensatoryWorkingDay: false,
});

describe('khoảng ngày của lưới', () => {
  it('tối đa 31 ngày; đến ngày không được trước từ ngày; thiếu ngày thì báo', () => {
    expect(gridRangeError({ from: '2026-12-01', to: '2026-12-31' })).toBeNull();
    expect(gridRangeError({ from: '2026-12-01', to: '2027-01-01' })).toBe('Tối đa 31 ngày một lần (đang chọn 32 ngày).');
    expect(gridRangeError({ from: '2026-12-10', to: '2026-12-09' })).toBe('Đến ngày phải sau hoặc bằng từ ngày.');
    expect(gridRangeError({ from: '', to: '2026-12-09' })).toBe('Chọn đủ từ ngày và đến ngày.');
  });

  it('chọn nhanh: tuần này, tuần sau, 2 tuần, tháng này — tính theo hôm nay', () => {
    const quick = gridQuickRanges('2026-12-10'); // Thứ 5

    expect(quick.map((q) => [q.label, q.range])).toEqual([
      ['Tuần này', { from: '2026-12-07', to: '2026-12-13' }],
      ['Tuần sau', { from: '2026-12-14', to: '2026-12-20' }],
      ['2 tuần', { from: '2026-12-07', to: '2026-12-20' }],
      ['Tháng này', { from: '2026-12-01', to: '2026-12-31' }],
    ]);
  });

  it('‹ › dịch đúng bằng độ dài khoảng đang xem', () => {
    expect(shiftGridRange({ from: '2026-12-07', to: '2026-12-13' }, 1)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(shiftGridRange({ from: '2026-12-01', to: '2026-12-10' }, -1)).toEqual({ from: '2026-11-21', to: '2026-11-30' });
  });
});

describe('giữ / bỏ ô đã sửa khi đổi ngày hoặc bớt nhân viên', () => {
  const edits = {
    [cellKey('e1', '2026-12-07')]: 'D_CD',
    [cellKey('e1', '2026-12-14')]: 'OFF',
    [cellKey('e2', '2026-12-08')]: 'D_HC',
  };

  it('ô ngoài khoảng mới bị bỏ và được đếm; ô còn trong khoảng giữ nguyên', () => {
    const result = dropEdits(edits, (_, date) => date >= '2026-12-07' && date <= '2026-12-13');

    expect(result.dropped).toBe(1);
    expect(result.edits).toEqual({ [cellKey('e1', '2026-12-07')]: 'D_CD', [cellKey('e2', '2026-12-08')]: 'D_HC' });
  });

  it('bớt nhân viên: bỏ mọi ô đã sửa của người đó', () => {
    const result = dropEdits(edits, (employeeId) => employeeId !== 'e1');

    expect(result.dropped).toBe(2);
    expect(Object.keys(result.edits)).toEqual([cellKey('e2', '2026-12-08')]);
  });

  it('không bỏ gì thì trả lại đúng đối tượng cũ', () => {
    expect(dropEdits(edits, () => true)).toEqual({ edits, dropped: 0 });
    expect(dropEdits(edits, () => true).edits).toBe(edits);
  });

  it('nạp lại lịch: ô đã sửa trùng mã đang có thì không còn là ô đã sửa', () => {
    const base = mergeGridBase(new Map([[cellKey('e1', '2026-12-07'), 'D_HC']]), [
      { employeeId: 'e2', employeeCode: 'E2', employeeName: 'B', legalEntityId: 'le1', days: [day('2026-12-08', 'D_HC')] } as TaRosterRow,
    ]);

    expect(base.get(cellKey('e1', '2026-12-07'))).toBe('D_HC');
    expect(pruneEdits(edits, base)).toEqual({ [cellKey('e1', '2026-12-07')]: 'D_CD', [cellKey('e1', '2026-12-14')]: 'OFF' });
  });
});

describe('thêm nhân viên vào lưới', () => {
  it('nối vào cuối, bỏ người đã có (không phân biệt hoa thường của id), dừng ở trần', () => {
    const result = mergeGridMembers([member('e1'), member('e2')], [member('E2'), member('e3'), member('e4'), member('e3')], 3);

    expect(result.members.map((m) => m.employeeId)).toEqual(['e1', 'e2', 'e3']);
    expect(result.added.map((m) => m.employeeId)).toEqual(['e3']);
    expect(result.duplicates).toBe(2);
    expect(result.overCap).toBe(1);
  });

  it('dòng bảng phân ca → nhân viên của lưới', () => {
    const row: TaRosterRow = { employeeId: 'e9', employeeCode: 'NV9', employeeName: 'Chín', legalEntityId: 'le2', orgUnitName: 'P', days: [] };
    expect(toGridMember(row)).toEqual({ employeeId: 'e9', employeeCode: 'NV9', employeeName: 'Chín', legalEntityId: 'le2' });
  });

  it('báo kết quả: đã thêm, đã có, không có trong bảng phân ca, vượt trần', () => {
    expect(describeGridAddResult({ added: 3, duplicates: 0, missing: 0, overCap: 0 }, 200)).toBe('Đã thêm 3 nhân viên vào lưới.');
    expect(describeGridAddResult({ added: 1, duplicates: 2, missing: 1, overCap: 4 }, 200)).toBe(
      'Đã thêm 1 nhân viên vào lưới. 2 nhân viên đã có trên lưới. 1 nhân viên không có trong bảng phân ca của khoảng ngày này (ngoài phạm vi quyền hoặc không làm việc). 4 nhân viên không thêm được vì lưới tối đa 200 nhân viên.'
    );
    expect(describeGridAddResult({ added: 0, duplicates: 1, missing: 0, overCap: 0 }, 200)).toBe('Không thêm nhân viên nào. 1 nhân viên đã có trên lưới.');
  });

  it('GET /roster gửi danh sách id thành tham số lặp lại `employeeIds` (ASP.NET gắn vào List<Guid>)', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ items: [], page: 1, pageSize: 100, totalItems: 0, totalPages: 0 });

    await taScheduleService.getRoster({ employeeIds: ['a', 'b'], fromDate: '2026-12-07', toDate: '2026-12-13', pageNumber: 1, pageSize: 100 });
    await taScheduleService.getRoster({ fromDate: '2026-12-07', toDate: '2026-12-13', pageNumber: 1, pageSize: 100 });

    expect(get).toHaveBeenNthCalledWith(1, '/ta/schedule/roster?employeeIds=a&employeeIds=b', {
      fromDate: '2026-12-07',
      toDate: '2026-12-13',
      pageNumber: 1,
      pageSize: 100,
    });
    expect(get).toHaveBeenNthCalledWith(2, '/ta/schedule/roster', expect.not.objectContaining({ employeeIds: expect.anything() }));
    get.mockRestore();
  });

  it('đọc bảng phân ca theo danh sách id: mỗi lần tối đa 50 id (URL không quá dài)', () => {
    const ids = Array.from({ length: 120 }, (_, i) => `id${i}`);
    const chunks = gridEntryIdChunks(ids);

    expect(chunks.map((c) => c.length)).toEqual([50, 50, 20]);
    expect(chunks.flat()).toEqual(ids);
  });
});
