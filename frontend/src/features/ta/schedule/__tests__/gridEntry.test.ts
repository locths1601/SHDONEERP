import { describe, expect, it } from 'vitest';
import type { TaOverrideImportPreview, TaOverrideImportRow, TaRosterDay, TaRosterRow } from '../types';
import {
  applyGridChanges,
  DAY_COLUMN_MAX_WIDTH,
  DAY_COLUMN_MIN_WIDTH,
  dayColumnWidth,
  buildGridRows,
  cellKey,
  changedCells,
  dayField,
  editsSignature,
  gridBaseValues,
  gridDateColumns,
  gridEntryRosterQuery,
  gridEntryScopeFromParams,
  patternOptionsFor,
  previewErrorsByCell,
  toImportRows,
} from '../utils/gridEntry';

/** T39 — logic thuần của lưới nhập đổi ca: bộ lọc, nạp sẵn, chỉ gửi ô đã đổi, gắn lỗi về đúng ô. */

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

const roster = (employeeId: string, employeeCode: string, codes: Record<string, string | null>, legalEntityId = 'le1'): TaRosterRow => ({
  employeeId,
  employeeCode,
  employeeName: `Tên ${employeeCode}`,
  legalEntityId,
  days: Object.entries(codes).map(([d, c]) => day(d, c)),
});

const D1 = '2026-12-07';
const D2 = '2026-12-08';
const ROWS = [roster('e1', 'NV001', { [D1]: 'D_HC', [D2]: 'D_HC' }), roster('e2', 'NV002', { [D1]: null, [D2]: 'OFF' })];
const DATES = [D1, D2];

describe('gridEntryScopeFromParams — cùng bộ lọc với Bảng phân ca', () => {
  it('lấy pháp nhân, đơn vị, từ khoá và khoảng ngày của kiểu xem quanh ngày mốc', () => {
    const scope = gridEntryScopeFromParams(new URLSearchParams('view=2weeks&from=2026-12-09&le=le1&ou=ou1&q=%20an%20'), '2026-01-01');

    expect(scope.view).toBe('2weeks');
    expect(scope.filter).toEqual({ legalEntityId: 'le1', orgUnitId: 'ou1', searchTerm: 'an', from: '2026-12-07', to: '2026-12-20' });
    expect(scope.periodLabel).toBe('07/12 – 20/12/2026');
  });

  it('không có bộ lọc: tuần chứa hôm nay, cả tháng thì trọn tháng', () => {
    expect(gridEntryScopeFromParams(new URLSearchParams(''), '2026-12-10').filter).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(gridEntryScopeFromParams(new URLSearchParams('view=month&from=2026-02-14'), '2026-12-10').filter).toMatchObject({
      from: '2026-02-01',
      to: '2026-02-28',
    });
  });

  it('đọc bảng phân ca theo trang 100 nhân viên (trần của SP)', () => {
    expect(gridEntryRosterQuery({ from: D1, to: D2, legalEntityId: 'le1' }, 2)).toEqual({
      legalEntityId: 'le1',
      orgUnitId: undefined,
      searchTerm: undefined,
      fromDate: D1,
      toDate: D2,
      pageNumber: 2,
      pageSize: 100,
    });
  });
});

describe('nạp sẵn và chỉ gửi ô đã đổi', () => {
  const base = gridBaseValues(ROWS);

  it('mỗi ô bắt đầu bằng mã mẫu ngày đang có; ô chưa gán lịch để trống', () => {
    const rows = buildGridRows(ROWS, DATES, base, {});

    expect(rows[0]).toMatchObject({ key: 'e1', employeeCode: 'NV001', [dayField(D1)]: 'D_HC', [dayField(D2)]: 'D_HC' });
    expect(rows[1]).toMatchObject({ key: 'e2', [dayField(D1)]: '', [dayField(D2)]: 'OFF' });
    expect(changedCells(rows, DATES, {})).toEqual([]);
  });

  it('chỉ ô có mã khác mã đang có được gửi; gõ lại đúng mã cũ hay xoá ô = không đổi', () => {
    let edits = applyGridChanges({}, base, [
      { rowKey: 'e1', field: dayField(D1), newValue: ' d_cd ' }, // đổi (chuẩn hoá viết hoa)
      { rowKey: 'e1', field: dayField(D2), newValue: 'D_HC' }, // trùng mã đang có
      { rowKey: 'e2', field: dayField(D1), newValue: 'OFF' }, // ô trống → có mã
      { rowKey: 'e2', field: 'employeeCode', newValue: 'X' }, // cột không phải ngày: bỏ qua
    ]);
    expect(edits).toEqual({ [cellKey('e1', D1)]: 'D_CD', [cellKey('e2', D1)]: 'OFF' });

    edits = applyGridChanges(edits, base, [{ rowKey: 'e2', field: dayField(D1), newValue: null }]); // xoá ô
    expect(edits).toEqual({ [cellKey('e1', D1)]: 'D_CD' });

    const rows = buildGridRows(ROWS, DATES, base, edits);
    const sent = changedCells(rows, DATES, edits);
    expect(toImportRows(sent)).toEqual([{ employeeCode: 'NV001', workDate: D1, patternCode: 'D_CD' }]);
    expect(rows[1][dayField(D1)]).toBe(''); // ô đã xoá hiện lại giá trị đã nạp
  });

  it('chữ ký đổi khi tập ô đã sửa đổi', () => {
    const a = changedCells(buildGridRows(ROWS, DATES, base, { [cellKey('e1', D1)]: 'X' }), DATES, { [cellKey('e1', D1)]: 'X' });
    const b = changedCells(buildGridRows(ROWS, DATES, base, { [cellKey('e1', D1)]: 'Y' }), DATES, { [cellKey('e1', D1)]: 'Y' });
    expect(editsSignature(a)).not.toBe(editsSignature(b));
    expect(editsSignature(a)).toBe(editsSignature([...a]));
  });
});

describe('kết quả kiểm tra → ô', () => {
  const importRow = (rowNumber: number, errors: string[]): TaOverrideImportRow => ({
    rowNumber,
    employeeCode: 'x',
    dateText: 'x',
    patternCode: 'x',
    errors,
    isValid: errors.length === 0,
  });

  it('rowNumber = vị trí ô trong yêu cầu → lỗi gắn đúng nhân viên × ngày', () => {
    const sent = [
      { key: cellKey('e1', D1), employeeId: 'e1', employeeCode: 'NV001', date: D1, patternCode: 'D_CD' },
      { key: cellKey('e2', D2), employeeId: 'e2', employeeCode: 'NV002', date: D2, patternCode: 'KHONGCO' },
    ];
    const preview: TaOverrideImportPreview = {
      fileName: '', totalRows: 2, validRows: 1, errorRows: 1, toCreate: 1, toUpdate: 0, employeeCount: 2, canCommit: false,
      rows: [importRow(0, []), importRow(1, ['Không có mẫu ngày KHONGCO.'])],
    };

    expect(previewErrorsByCell(preview, sent)).toEqual([
      { key: cellKey('e2', D2), employeeCode: 'NV002', date: D2, messages: ['Không có mẫu ngày KHONGCO.'] },
    ]);
  });
});

describe('danh sách chọn và cột ngày', () => {
  it('mẫu dùng chung + mẫu riêng của pháp nhân nhân viên; mẫu riêng thắng khi trùng mã', () => {
    const options = patternOptionsFor(
      [
        { id: '1', code: 'D_HC', name: 'Hành chính', shiftCode: 'HC' },
        { id: '2', code: 'D_HC', name: 'Hành chính riêng', shiftCode: 'HC2', legalEntityId: 'le1' },
        { id: '3', code: 'OFF', name: 'Nghỉ' },
        { id: '4', code: 'KHAC', name: 'Của pháp nhân khác', legalEntityId: 'le2' },
      ],
      'le1'
    );

    expect(options.map((o) => o.value)).toEqual(['D_HC', 'OFF']);
    expect(options[0].sublabel).toBe('Hành chính riêng · HC2');
    expect(options[1].sublabel).toBe('Nghỉ · Ngày nghỉ');
  });

  it('một cột mỗi ngày của khoảng, nhãn thứ + ngày, đánh dấu cuối tuần', () => {
    const cols = gridDateColumns({ from: '2026-12-11', to: '2026-12-13' });

    expect(cols.map((c) => c.field)).toEqual(['d_2026-12-11', 'd_2026-12-12', 'd_2026-12-13']);
    expect(cols.map((c) => c.isWeekend)).toEqual([false, true, true]);
    expect(cols[0].label).toContain('11/12');
  });

  it('cột ngày đủ rộng cho mã dài nhất, trong khoảng tối thiểu / tối đa', () => {
    expect(dayColumnWidth([])).toBe(DAY_COLUMN_MIN_WIDTH);
    expect(dayColumnWidth(['D_OFF'])).toBe(DAY_COLUMN_MIN_WIDTH);
    expect(dayColumnWidth(['D_VP_EDU', 'D_EDU_OFFICE'])).toBe(Math.ceil(12 * 7.5) + 34);
    expect(dayColumnWidth(['X'.repeat(60)])).toBe(DAY_COLUMN_MAX_WIDTH);
  });
});
