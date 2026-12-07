import { describe, expect, it } from 'vitest';
import type { TaRosterDay, TaRosterRequest, TaRosterRow, TaRosterShiftCount, TaRosterSummaryDay } from '../types';
import { formatRosterTotals, rosterRowTotals } from '../utils/roster';
import { OT_COMPENSATION_LABELS } from '../../requests';
import {
  ROSTER_MODE_OPTIONS,
  ROSTER_SUMMARY_COLLAPSED_KEY,
  formatHoursShort,
  groupRosterRequests,
  parseRosterMode,
  resolveRosterMode,
  rosterCompactShiftRange,
  rosterDayHours,
  rosterDayMarkers,
  rosterLeaveCellText,
  rosterMarker,
  rosterOtChipLabel,
  rosterOtCompensationLabel,
  rosterOtIsCompOff,
  rosterPersonTotals,
  rosterRequestCard,
  rosterRequestKey,
  rosterSummaryCell,
} from '../utils/rosterOverlay';

const day = (over: Partial<TaRosterDay> = {}): TaRosterDay => ({
  workDate: '2026-12-01T00:00:00',
  isoDayOfWeek: 2,
  hasEmployment: true,
  source: 'OrgUnit',
  requiredOneShift: true,
  shiftCode: 'HC',
  isCompensatoryWorkingDay: false,
  dayType: 'Workday',
  requiredMinutes: 480,
  ...over,
});

const req = (over: Partial<TaRosterRequest> = {}): TaRosterRequest => ({
  requestType: 'Leave',
  requestId: 'r1',
  employeeId: 'e1',
  workDate: '2026-12-01T00:00:00',
  status: 'Approved',
  startAt: null,
  endAt: null,
  minutes: 0,
  rowVersionBase64: null,
  canDecide: false,
  decideRoute: null,
  detailScope: null,
  unit: null,
  halfDaySession: null,
  payType: null,
  leaveTypeName: null,
  mode: null,
  compensation: null,
  lateInMinutes: null,
  earlyOutMinutes: null,
  missionKind: null,
  ...over,
});

describe('rosterOverlay — chế độ xem', () => {
  it('5 chế độ, nhãn đầy đủ và nhãn ngắn', () => {
    expect(ROSTER_MODE_OPTIONS.map((o) => [o.value, o.label, o.shortLabel])).toEqual([
      ['overview', 'Lịch tổng hợp', 'Tổng hợp'],
      ['shifts', 'Bảng phân ca', 'Phân ca'],
      // §9: chế độ phép đổi nhãn, giữ giá trị URL `mode=leave` để link cũ còn chạy.
      ['leave', 'Nghỉ phép', 'Nghỉ phép'],
      ['ot', 'Lịch tăng ca', 'Tăng ca'],
      ['hours', 'Giờ làm việc', 'Giờ làm'],
    ]);
  });

  it('parseRosterMode chỉ nhận giá trị hợp lệ', () => {
    expect(parseRosterMode('ot')).toBe('ot');
    expect(parseRosterMode('foo')).toBeNull();
    expect(parseRosterMode(null)).toBeNull();
    expect(parseRosterMode(undefined)).toBeNull();
  });

  it('resolveRosterMode: URL → đã nhớ → overview; đọc bộ nhớ lỗi coi như chưa nhớ', () => {
    expect(resolveRosterMode('hours', () => 'ot')).toBe('hours');
    expect(resolveRosterMode(null, () => 'ot')).toBe('ot');
    expect(resolveRosterMode('foo', () => 'leave')).toBe('leave');
    expect(resolveRosterMode(null, () => 'rác')).toBe('overview');
    expect(resolveRosterMode(null, () => null)).toBe('overview');
    expect(
      resolveRosterMode(null, () => {
        throw new Error('blocked');
      })
    ).toBe('overview');
  });
});

describe('rosterOverlay — gom đơn theo ô', () => {
  it('khoá (nhân viên, ngày) bỏ phần giờ và không phân biệt hoa thường', () => {
    expect(rosterRequestKey('E1', '2026-12-01T00:00:00')).toBe(rosterRequestKey('e1', '2026-12-01'));
    const map = groupRosterRequests([req({ requestId: 'a' }), req({ requestId: 'b', requestType: 'Ot' }), req({ requestId: 'c', workDate: '2026-12-02T00:00:00' })]);
    expect(map.get(rosterRequestKey('e1', '2026-12-01'))?.map((r) => r.requestId)).toEqual(['a', 'b']);
    expect(map.get(rosterRequestKey('e1', '2026-12-02'))?.map((r) => r.requestId)).toEqual(['c']);
  });
});

describe('rosterOverlay — giờ làm việc', () => {
  it('formatHoursShort', () => {
    expect(formatHoursShort(480)).toBe('8h');
    expect(formatHoursShort(450)).toBe('7h30');
    expect(formatHoursShort(0)).toBe('0h');
    expect(formatHoursShort(125)).toBe('2h05');
  });

  it('giờ kế hoạch = chuẩn − phép đã duyệt; có thể mất = MIN(kế hoạch, phép chờ duyệt)', () => {
    const requests = [
      req({ unit: 'HalfDay', halfDaySession: 'AM', minutes: 240 }),
      req({ requestId: 'r2', status: 'Submitted', unit: 'Hour', minutes: 120 }),
      // Công tác, OT, trễ / sớm không trừ, không cộng.
      req({ requestId: 'r3', requestType: 'Mission', minutes: 480 }),
      req({ requestId: 'r4', requestType: 'Ot', minutes: 120 }),
    ];
    expect(rosterDayHours(day(), requests)).toEqual({ plannedMinutes: 240, atRiskMinutes: 120, isHoliday: false });
  });

  it('phép đã duyệt vượt giờ chuẩn → 0; chờ duyệt vượt kế hoạch → chỉ mất phần còn lại', () => {
    expect(rosterDayHours(day(), [req({ unit: 'Day', minutes: 600 })])).toEqual({ plannedMinutes: 0, atRiskMinutes: 0, isHoliday: false });
    expect(rosterDayHours(day(), [req({ unit: 'HalfDay', minutes: 240 }), req({ requestId: 'p', status: 'Submitted', unit: 'Day', minutes: 480 })])).toEqual({
      plannedMinutes: 240,
      atRiskMinutes: 240,
      isHoliday: false,
    });
  });

  it('ngày lễ → 0 giờ kế hoạch dù có giờ chuẩn; ngày không bắt buộc → 0', () => {
    expect(rosterDayHours(day({ dayType: 'Holiday' }), [req({ status: 'Submitted', minutes: 240 })])).toEqual({ plannedMinutes: 0, atRiskMinutes: 0, isHoliday: true });
    expect(rosterDayHours(day({ requiredMinutes: 0, dayType: 'Weekend' }), [req({ status: 'Submitted', minutes: 0 })])).toEqual({
      plannedMinutes: 0,
      atRiskMinutes: 0,
      isHoliday: false,
    });
  });
});

describe('rosterOverlay — dấu hiệu trong ô', () => {
  const mixed = [
    req({ requestId: 'le', requestType: 'LateEarly', status: 'Approved', lateInMinutes: 15 }),
    req({ requestId: 'ot', requestType: 'Ot', status: 'Submitted', minutes: 120, compensation: 'CompOff' }),
    req({ requestId: 'm', requestType: 'Mission', status: 'Approved', minutes: 480 }),
    req({ requestId: 'l', requestType: 'Leave', status: 'Approved', unit: 'HalfDay', halfDaySession: 'PM', minutes: 240, leaveTypeName: 'Phép năm' }),
  ];

  it('tổng hợp: Phép → Công tác → OT → Trễ/sớm, tối đa 3, còn lại +N', () => {
    const { markers, overflow } = rosterDayMarkers(mixed, 'overview');
    expect(markers.map((m) => m.kind)).toEqual(['Leave', 'Mission', 'Ot']);
    expect(markers.map((m) => m.label)).toEqual(['Phép PM', 'CT', 'OT 2h']);
    expect(overflow).toBe(1);
    expect(markers[0].pending).toBe(false);
    expect(markers[2].pending).toBe(true);
    // Tên loại phép chỉ nằm trong tooltip, không trên nhãn.
    expect(markers[0].label).not.toContain('Phép năm');
    expect(markers[0].title).toContain('Phép năm');
    expect(markers[0].title).toContain('Đã duyệt');
    expect(markers[2].title).toContain('Chờ duyệt');
  });

  it('không được xem loại phép → tooltip ghi "Nghỉ phép"', () => {
    const { markers } = rosterDayMarkers([req({ unit: 'Day', minutes: 480 })], 'overview');
    expect(markers[0].title).toContain('Nghỉ phép');
  });

  it('chế độ Nghỉ phép chỉ giữ đơn nghỉ (§9: bỏ công tác, OT, trễ / sớm); Lịch tăng ca chỉ giữ OT; Bảng phân ca không có dấu hiệu', () => {
    expect(rosterDayMarkers(mixed, 'leave').markers.map((m) => m.kind)).toEqual(['Leave']);
    expect(rosterDayMarkers(mixed, 'leave').overflow).toBe(0);
    expect(rosterDayMarkers(mixed, 'ot').markers.map((m) => m.kind)).toEqual(['Ot']);
    expect(rosterDayMarkers(mixed, 'shifts')).toEqual({ markers: [], overflow: 0 });
  });
});

describe('rosterOverlay — ô chế độ Nghỉ phép (§9)', () => {
  it('loại phép (nếu được xem) + cả ngày / buổi / giờ, gọn dần theo bề rộng ô', () => {
    const fullDay = rosterLeaveCellText(req({ unit: 'Day', minutes: 480, leaveTypeName: 'Phép năm' }));
    expect(fullDay).toEqual({ head: 'Phép năm', detail: 'Cả ngày', short: 'Cả ngày', tiny: 'Phép' });
    const pm = rosterLeaveCellText(req({ unit: 'HalfDay', halfDaySession: 'PM', minutes: 240, leaveTypeName: 'Phép năm' }));
    expect(pm).toEqual({ head: 'Phép năm', detail: 'Buổi chiều', short: 'Chiều', tiny: 'PM' });
    const hour = rosterLeaveCellText(req({ unit: 'Hour', minutes: 120, startAt: '2026-12-01T08:00:00', endAt: '2026-12-01T10:00:00' }));
    // Loại phép bị che (§6.3) → "Nghỉ phép".
    expect(hour).toEqual({ head: 'Nghỉ phép', detail: '2h · 08:00–10:00', short: '2h', tiny: '2h' });
  });
});

describe('rosterOverlay — nhãn gọn chế độ Lịch tăng ca và giờ ca', () => {
  const ot = (over: Partial<TaRosterRequest>) => req({ requestType: 'Ot', ...over });

  it('hình thức bù dùng đúng nhãn chung của phân hệ đơn từ (một nguồn, không lệch ngăn chi tiết đơn)', () => {
    expect(rosterOtCompensationLabel('Pay')).toBe(OT_COMPENSATION_LABELS.Pay);
    expect(rosterOtCompensationLabel('CompOff')).toBe(OT_COMPENSATION_LABELS.CompOff);
    expect(rosterOtCompensationLabel('Khác')).toBe('Khác');
    expect(rosterOtCompensationLabel(null)).toBeNull();
    expect(rosterMarker(ot({ minutes: 120, compensation: 'Pay' })).title).toBe(`Tăng ca · 2h · ${OT_COMPENSATION_LABELS.Pay} · Đã duyệt`);
    expect(rosterRequestCard(ot({ minutes: 120, compensation: 'CompOff' })).detail).toBe(`2h · ${OT_COMPENSATION_LABELS.CompOff}`);
  });

  it('mỗi đơn OT: chỉ khung giờ gọn (ô tuần) hoặc số giờ (ô hẹp / đơn theo giờ); hình thức bù theo màu', () => {
    const range = ot({ minutes: 120, compensation: 'Pay', startAt: '2026-12-01T18:00:00', endAt: '2026-12-01T20:00:00' });
    expect(rosterOtChipLabel(range, true)).toBe('18–20');
    expect(rosterOtChipLabel(range, false)).toBe('2h');
    const half = ot({ minutes: 90, compensation: 'CompOff', startAt: '2026-12-01T17:30:00', endAt: '2026-12-01T19:00:00' });
    expect(rosterOtChipLabel(half, true)).toBe('17:30–19');
    expect(rosterOtChipLabel(half, false)).toBe('1h30');
    expect(rosterOtChipLabel(ot({ minutes: 60, compensation: 'CompOff' }), true)).toBe('1h');
    expect(rosterOtIsCompOff(half)).toBe(true);
    expect(rosterOtIsCompOff(range)).toBe(false);
    expect(rosterOtIsCompOff(ot({}))).toBe(false);
  });

  it('giờ ca gọn cho dòng ca của ô tuần có dấu hiệu', () => {
    expect(rosterCompactShiftRange(480, 1050)).toBe('08–17:30');
    expect(rosterCompactShiftRange(480, 1020)).toBe('08–17');
    expect(rosterCompactShiftRange(1320, 1800)).toBe('22–06 (+1)');
    expect(rosterCompactShiftRange(null, 1020)).toBe('');
  });
});

describe('rosterOverlay — cột tổng mỗi người', () => {
  /**
   * 30/11 – 06/12/2026: T2–T7 có giờ chuẩn 8h (6 ngày có ca), CN là ngày lễ (vẫn có giờ chuẩn — không tính).
   * T2 phép cả ngày đã duyệt, T3 phép nửa ngày đã duyệt, T4 phép cả ngày chờ duyệt, CN phép trên ngày lễ (bỏ qua);
   * T5, T6 công tác đã duyệt, T7 công tác chờ duyệt; OT đã duyệt 4h (T2) + 2h (T3), chờ duyệt 2h (T4).
   */
  const dates = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
  const personRow: TaRosterRow = {
    employeeId: 'e1',
    employeeCode: 'NV001',
    employeeName: 'Nguyễn Văn A',
    legalEntityId: 'le1',
    days: dates.map((d, i) =>
      day({
        workDate: `${d}T00:00:00`,
        isoDayOfWeek: i + 1,
        shiftCardCount: 1,
        ...(i === 6 ? { dayType: 'Holiday', holidayName: 'Lễ' } : {}),
      })
    ),
  };
  const at = (date: string, over: Partial<TaRosterRequest>) => req({ workDate: `${date}T00:00:00`, ...over });
  const byKey = groupRosterRequests([
    at('2026-11-30', { requestId: 'l1', unit: 'Day', minutes: 480 }),
    at('2026-12-01', { requestId: 'l2', unit: 'HalfDay', halfDaySession: 'AM', minutes: 240 }),
    at('2026-12-02', { requestId: 'l3', unit: 'Day', status: 'Submitted', minutes: 480 }),
    at('2026-12-06', { requestId: 'l4', unit: 'Day', minutes: 480 }),
    at('2026-12-03', { requestId: 'm1', requestType: 'Mission', minutes: 480 }),
    at('2026-12-04', { requestId: 'm2', requestType: 'Mission', minutes: 480 }),
    at('2026-12-05', { requestId: 'm3', requestType: 'Mission', status: 'Submitted', minutes: 480 }),
    at('2026-11-30', { requestId: 'o1', requestType: 'Ot', minutes: 240 }),
    at('2026-12-01', { requestId: 'o2', requestType: 'Ot', minutes: 120 }),
    at('2026-12-02', { requestId: 'o3', requestType: 'Ot', status: 'Submitted', minutes: 120 }),
  ]);

  it('tổng hợp: ngày làm (trừ ngày nghỉ phép cả ngày) · ngày phép đã duyệt có phần lẻ (R10)', () => {
    expect(rosterPersonTotals('overview', personRow, byKey).text).toBe('5 ngày làm · 1,5 ngày phép');
  });

  it('phân ca: đúng như cột tổng hôm nay', () => {
    const t = rosterPersonTotals('shifts', personRow, byKey);
    expect(t.text).toBe(formatRosterTotals(rosterRowTotals(personRow.days)));
  });

  it('nghỉ phép (§9): ngày phép đã duyệt · ngày phép chờ duyệt; không còn ngày công tác', () => {
    expect(rosterPersonTotals('leave', personRow, byKey).text).toBe('1,5 ngày phép · chờ duyệt 1 ngày');
    // Không có phép chờ duyệt → bỏ phần chờ.
    const approvedOnly = groupRosterRequests([...byKey.values()].flat().filter((r) => r.status === 'Approved'));
    expect(rosterPersonTotals('leave', personRow, approvedOnly).text).toBe('1,5 ngày phép');
    // Phép chờ duyệt trên ngày đã nghỉ nửa ngày: chỉ tính phần còn lại của ngày (không quá 1 ngày / ngày).
    const overlap = groupRosterRequests([at('2026-12-01', { requestId: 'a', unit: 'HalfDay', minutes: 240 }), at('2026-12-01', { requestId: 'p', unit: 'Day', status: 'Submitted', minutes: 480 })]);
    expect(rosterPersonTotals('leave', personRow, overlap).text).toBe('0,5 ngày phép · chờ duyệt 0,5 ngày');
    // Ngày không bắt buộc (giờ chuẩn 0) không đếm.
    const offRow: TaRosterRow = { ...personRow, days: personRow.days.map((d) => ({ ...d, requiredMinutes: 0, dayType: 'Weekend' })) };
    expect(rosterPersonTotals('leave', offRow, byKey).text).toBe('0 ngày phép');
  });

  it('tăng ca: giờ OT đã duyệt · chờ duyệt; không có chờ duyệt thì bỏ phần chờ', () => {
    expect(rosterPersonTotals('ot', personRow, byKey).text).toBe('6h OT · chờ 2h');
    const approvedOnly = groupRosterRequests([at('2026-11-30', { requestId: 'o1', requestType: 'Ot', minutes: 240 })]);
    expect(rosterPersonTotals('ot', personRow, approvedOnly).text).toBe('4h OT');
  });

  it('giờ làm việc: tổng giờ kế hoạch cả kỳ', () => {
    expect(rosterPersonTotals('hours', personRow, byKey).text).toBe('36h');
  });

  it('nhãn gọn trên ô: một nhãn chính + tối đa một dòng phụ theo chế độ', () => {
    const pick = (mode: Parameters<typeof rosterPersonTotals>[0], map = byKey) => {
      const { main, sub, subNarrow } = rosterPersonTotals(mode, personRow, map);
      return { main, sub, subNarrow };
    };
    expect(pick('overview')).toEqual({ main: '5 làm', sub: '1,5 phép', subNarrow: '1,5 phép' });
    expect(pick('leave')).toEqual({ main: '1,5 phép', sub: 'chờ 1', subNarrow: 'chờ 1' });
    expect(pick('ot')).toEqual({ main: '6h OT', sub: 'chờ 2h', subNarrow: 'chờ 2h' });
    expect(pick('hours')).toEqual({ main: '36h', sub: null, subNarrow: null });
    // Phân ca: công lễ chỉ ở dòng phụ kiểu tuần; cột hẹp chỉ còn số công (lễ trong tooltip / nhãn đọc được).
    expect(pick('shifts')).toEqual({ main: '7 ngày', sub: '7 công · lễ 1', subNarrow: '7 công' });
    // Giá trị 0 không thành dòng phụ.
    const none = new Map<string, TaRosterRequest[]>();
    expect(pick('overview', none)).toEqual({ main: '6 làm', sub: null, subNarrow: null });
    expect(pick('leave', none)).toEqual({ main: '0 phép', sub: null, subNarrow: null });
    expect(pick('ot', none)).toEqual({ main: '0h OT', sub: null, subNarrow: null });
  });

  // OT: 125 phút / ngày × 31 ngày = 64h35 (đã vượt trần OT tháng theo luật) — đủ làm trường hợp xấu nhất.
  it('nhãn gọn vừa cột hẹp (~56px ≈ 9 ký tự) với số lớn nhất thực tế của một tháng', () => {
    const month = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    const big: TaRosterRow = {
      ...personRow,
      days: month.map((d, i) => day({ workDate: `${d}T00:00:00`, isoDayOfWeek: (i % 7) + 1, shiftCardCount: 1.5 })),
    };
    const map = groupRosterRequests(
      month.flatMap((d, i) => [
        ...(i < 21 ? [at(d, { requestId: `l${i}`, unit: 'HalfDay', minutes: 240 })] : []),
        at(d, { requestId: `m${i}`, requestType: 'Mission', minutes: 480 }),
        at(d, { requestId: `o${i}`, requestType: 'Ot', minutes: 125 }),
        at(d, { requestId: `p${i}`, requestType: 'Ot', status: 'Submitted', minutes: 125 }),
      ])
    );
    for (const mode of ROSTER_MODE_OPTIONS.map((o) => o.value)) {
      const { main, subNarrow } = rosterPersonTotals(mode, big, map);
      expect(main.length, `${mode} main "${main}"`).toBeLessThanOrEqual(9);
      if (subNarrow) expect(subNarrow.length, `${mode} sub "${subNarrow}"`).toBeLessThanOrEqual(9);
    }
    expect(rosterPersonTotals('overview', big, map).subNarrow).toBe('10,5 phép');
  });

  it('mỗi chế độ có tooltip giải thích (không rỗng)', () => {
    for (const mode of ROSTER_MODE_OPTIONS.map((o) => o.value)) {
      expect(rosterPersonTotals(mode, personRow, byKey).title.length).toBeGreaterThan(0);
    }
  });
});

describe('rosterOverlay — dòng tổng mỗi ngày', () => {
  const sumDay = (over: Partial<TaRosterSummaryDay> = {}): TaRosterSummaryDay => ({
    workDate: '2026-12-01T00:00:00',
    scheduledCount: 12,
    workingCount: 10,
    onLeaveSureCount: 2,
    missionCount: 1,
    maybeAbsentCount: 2,
    otApprovedMinutes: 360,
    otPendingMinutes: 120,
    plannedMinutes: 4800,
    plannedMinutesAtRisk: 480,
    ...over,
  });
  const shiftCounts: TaRosterShiftCount[] = [
    { workDate: '2026-12-01T00:00:00', shiftCode: 'HC', count: 8 },
    { workDate: '2026-12-01T00:00:00', shiftCode: 'CA2', count: 4 },
    { workDate: '2026-12-02T00:00:00', shiftCode: 'HC', count: 9 },
  ];

  it('khoá nhớ thu gọn dòng tổng', () => {
    expect(ROSTER_SUMMARY_COLLAPSED_KEY).toBe('shd.ta.roster.summaryCollapsed');
  });

  it('tổng hợp: số đi làm là nhãn chính, tooltip chia nhóm đầy đủ', () => {
    const c = rosterSummaryCell('overview', sumDay(), shiftCounts);
    expect(c.main).toBe('10');
    expect(c.title).toBe('Có ca 12 · Đi làm 10 (công tác 1 · có thể vắng 2) · Nghỉ 2');
    expect(c.sub).not.toBeNull();
  });

  it('tổng hợp: không nghỉ, không vắng, không công tác → không có dòng phụ', () => {
    const c = rosterSummaryCell('overview', sumDay({ scheduledCount: 10, onLeaveSureCount: 0, missionCount: 0, maybeAbsentCount: 0 }), shiftCounts);
    expect(c.main).toBe('10');
    expect(c.sub).toBeNull();
    expect(c.subNarrow).toBeNull();
  });

  it('ô hẹp: chỉ ngoại lệ vắng — nghỉ chắc chắn "−N" → có thể vắng "?N"; chỉ có công tác thì không có dòng phụ', () => {
    expect(rosterSummaryCell('overview', sumDay(), shiftCounts).subNarrow).toBe('−2');
    expect(rosterSummaryCell('overview', sumDay({ onLeaveSureCount: 0 }), shiftCounts).subNarrow).toBe('?2');
    expect(rosterSummaryCell('overview', sumDay({ onLeaveSureCount: 0, maybeAbsentCount: 0 }), shiftCounts).subNarrow).toBeNull();
    // Tăng ca / giờ làm: dòng phụ hẹp như dòng phụ rộng (phần chờ duyệt).
    expect(rosterSummaryCell('ot', sumDay(), shiftCounts).subNarrow).toBe('chờ 2h');
    expect(rosterSummaryCell('hours', sumDay(), shiftCounts).subNarrow).toBe('có thể −8h');
    expect(rosterSummaryCell('shifts', sumDay(), shiftCounts).subNarrow).toBeNull();
  });

  it('nghỉ phép (§9): Nghỉ (chắc chắn) là nhãn chính · Chờ duyệt (có thể vắng) là dòng phụ; không còn Có ca / Đi làm / Công tác', () => {
    const c = rosterSummaryCell('leave', sumDay(), shiftCounts);
    expect(c.main).toBe('2');
    expect(c.sub).toBe('chờ 2');
    expect(c.subNarrow).toBe('chờ 2');
    expect(c.title).toBe('Nghỉ 2 · Chờ duyệt (có thể vắng) 2');
    expect(c.title).not.toMatch(/Có ca|Đi làm|công tác/i);
    const none = rosterSummaryCell('leave', sumDay({ onLeaveSureCount: 0, maybeAbsentCount: 0 }), shiftCounts);
    expect(none).toEqual({ main: '0', sub: null, subNarrow: null, title: 'Nghỉ 0 · Chờ duyệt (có thể vắng) 0' });
  });

  it('giờ làm việc: giờ kế hoạch · có thể mất', () => {
    const c = rosterSummaryCell('hours', sumDay(), shiftCounts);
    expect(c.main).toBe('80h');
    expect(c.sub).toBe('có thể −8h');
    expect(rosterSummaryCell('hours', sumDay({ plannedMinutesAtRisk: 0 }), shiftCounts).sub).toBeNull();
  });

  it('tăng ca: giờ OT đã duyệt · chờ duyệt', () => {
    const c = rosterSummaryCell('ot', sumDay(), shiftCounts);
    expect(c.main).toBe('6h');
    expect(c.sub).toBe('chờ 2h');
    expect(rosterSummaryCell('ot', sumDay({ otPendingMinutes: 0 }), shiftCounts).sub).toBeNull();
  });

  it('phân ca: số người theo từng ca của đúng ngày đó', () => {
    const c = rosterSummaryCell('shifts', sumDay(), shiftCounts);
    expect(c.main).toBe('HC 8 · CA2 4');
    expect(c.sub).toBeNull();
    expect(rosterSummaryCell('shifts', sumDay({ workDate: '2026-12-02T00:00:00' }), shiftCounts).main).toBe('HC 9');
  });
});
