import React from 'react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CARD_COUNT_MODE_LABELS, LEAVE_PAY_TYPE_LABELS, ROUNDING_FORMULA_LABELS } from './constants';
import {
  DAY_TYPE_LABELS,
  NONE_OPTION,
  formatNumberVi,
  formatDuration,
  formatOffsetRange,
  OffDayBadge,
  YesNoBadge,
  toInt,
  toNumberOrNull,
  type TaFormValues,
} from '../shared';
import type {
  TaAnyCatalogItem,
  TaCatalogKey,
  TaConfigItem,
  TaDailyPattern,
  TaGeneralRule,
  TaLateEarlyRule,
  TaLeaveType,
  TaLogRule,
  TaOtScaleSet,
  TaShift,
  TaWeeklyPattern,
} from './types';
import { toPeriodPayload, validateShiftPeriods } from './utils/shiftPeriods';
import { CardCountModeBadge, LeavePayTypeBadge } from './components/SetupBadges';
import { type CatalogSectionProps } from './components/catalogSection';
import { GeneralRuleFields, LateEarlyRuleFields, LeaveTypeFields, LogRuleFields, validateThresholds } from './components/RuleSections';
import { OtScaleLinesEditor, validateOtLines, type OtLineFormRow } from './components/OtScaleLinesEditor';
import { ShiftFields } from './components/ShiftFields';
import { newPeriodRow, periodToRow, rowToPeriodInput, type ShiftPeriodRow } from './components/ShiftPeriodEditor';
import { DailyPatternFields, WEEK_DAY_CODE_FIELDS, WEEK_DAY_FIELDS, WeeklyPatternFields } from './components/PatternFields';
import { WeekChips } from './components/WeekChips';

/** Cột riêng của danh mục (ngoài Mã, Tên, Phạm vi, Trạng thái, Thao tác). */
export interface TaCatalogColumn<T = TaAnyCatalogItem> {
  key: string;
  label: string;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
  /**
   * Giá trị thô của ô (chữ / số) cho sắp xếp, lọc nhanh, gom nhóm, tô màu có điều kiện và chép TSV của lưới —
   * bắt buộc vì ô hiển thị bằng nhãn màu / JSX nên lưới không tự đọc được chữ.
   */
  value: (item: T) => string | number;
  render: (item: T) => React.ReactNode;
}

/** Định nghĩa một danh mục, kiểm tra kiểu theo đúng loại mục của danh mục đó. */
interface TaCatalogDefOf<T extends TaConfigItem> {
  key: TaCatalogKey;
  label: string;
  shortLabel: string;
  createLabel: string;
  codeExample: string;
  description: string;
  columns: TaCatalogColumn<T>[];
  /** Giá trị form riêng của danh mục (mục null = tạo mới). */
  defaults: (item: T | null) => Record<string, unknown>;
  /** Form → trường riêng của payload tạo / sửa. */
  toPayload: (values: TaFormValues) => Record<string, unknown>;
  /** Kiểm tra chéo phía client; trả về { tên trường: thông báo }. */
  validate?: (values: TaFormValues) => Partial<Record<string, string>>;
  /** Khối trường riêng trong ngăn kéo (kiểu hàm thường để nhận được cả section không dùng `item`). */
  Section: (props: CatalogSectionProps<T> & { periodServerError?: string }) => React.ReactNode;
}

/** Dạng chung (đã xoá kiểu mục) để trang / ngăn kéo dùng cho mọi danh mục. */
export type TaCatalogDef = TaCatalogDefOf<TaAnyCatalogItem>;

/**
 * Khai báo danh mục với kiểu mục cụ thể rồi đưa về dạng chung. Đây là chỗ DUY NHẤT ép kiểu:
 * trang luôn truyền cho `columns` / `defaults` / `Section` đúng mục của danh mục đang mở (theo `key`).
 */
const defineCatalog = <T extends TaConfigItem>(def: TaCatalogDefOf<T>): TaCatalogDef => def as unknown as TaCatalogDef;

const muted = (text: React.ReactNode) => <span className="text-xs text-slate-400 dark:text-slate-500">{text}</span>;
const mono = (text: React.ReactNode) => <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">{text}</span>;
const yesNo = (v: boolean) => <YesNoBadge value={v} />;
const yesNoText = (v: boolean) => (v ? 'Có' : 'Không');
const refOrNull = (v: unknown) => (v && v !== NONE_OPTION ? String(v) : null);

// ------------------------------------------------------------------ Định nghĩa từng danh mục

const logRules = defineCatalog<TaLogRule>({
  key: 'log-rules',
  label: 'Quy tắc nhận log',
  shortLabel: 'Nhận log',
  createLabel: 'Thêm quy tắc nhận log',
  codeExample: 'LOG_STD',
  description: 'Khung giờ nhận log quanh giờ vào / ra ca và khoảng bỏ log trùng.',
  columns: [
    { key: 'inWindow', label: 'Log vào (trước / sau)', width: '160px', value: (i: TaLogRule) => `${i.beforeTimeInMinutes} / ${i.afterTimeInMinutes} phút`, render: (i: TaLogRule) => mono(`${i.beforeTimeInMinutes} / ${i.afterTimeInMinutes} phút`) },
    { key: 'outWindow', label: 'Log ra (trước / sau)', width: '160px', value: (i: TaLogRule) => `${i.beforeTimeOutMinutes} / ${i.afterTimeOutMinutes} phút`, render: (i: TaLogRule) => mono(`${i.beforeTimeOutMinutes} / ${i.afterTimeOutMinutes} phút`) },
    { key: 'dup', label: 'Bỏ trùng', width: '100px', value: (i: TaLogRule) => i.rejectDuplicateWithinMinutes, render: (i: TaLogRule) => mono(`${i.rejectDuplicateWithinMinutes} phút`) },
  ],
  defaults: (i: TaLogRule | null) => ({
    beforeTimeInMinutes: i?.beforeTimeInMinutes ?? 120,
    afterTimeInMinutes: i?.afterTimeInMinutes ?? 240,
    beforeTimeOutMinutes: i?.beforeTimeOutMinutes ?? 240,
    afterTimeOutMinutes: i?.afterTimeOutMinutes ?? 360,
    rejectDuplicateWithinMinutes: i?.rejectDuplicateWithinMinutes ?? 1,
  }),
  toPayload: (v) => ({
    beforeTimeInMinutes: toInt(v.beforeTimeInMinutes),
    afterTimeInMinutes: toInt(v.afterTimeInMinutes),
    beforeTimeOutMinutes: toInt(v.beforeTimeOutMinutes),
    afterTimeOutMinutes: toInt(v.afterTimeOutMinutes),
    rejectDuplicateWithinMinutes: toInt(v.rejectDuplicateWithinMinutes),
  }),
  Section: LogRuleFields,
});

const lateEarlyRules = defineCatalog<TaLateEarlyRule>({
  key: 'late-early-rules',
  label: 'Quy tắc trễ / sớm',
  shortLabel: 'Trễ / sớm',
  createLabel: 'Thêm quy tắc trễ / sớm',
  codeExample: 'LATE_10',
  description: 'Số phút được phép vào trễ / về sớm không bị trừ.',
  columns: [
    { key: 'late', label: 'Cho trễ', width: '90px', value: (i: TaLateEarlyRule) => i.allowLateInMinutes, render: (i: TaLateEarlyRule) => mono(`${i.allowLateInMinutes} phút`) },
    { key: 'early', label: 'Cho sớm', width: '90px', value: (i: TaLateEarlyRule) => i.allowEarlyOutMinutes, render: (i: TaLateEarlyRule) => mono(`${i.allowEarlyOutMinutes} phút`) },
    { key: 'endpoints', label: 'Theo mốc ca', width: '110px', value: (i: TaLateEarlyRule) => yesNoText(i.basedOnShiftEndPoints), render: (i: TaLateEarlyRule) => yesNo(i.basedOnShiftEndPoints) },
    { key: 'holiday', label: 'Áp ngày lễ', width: '100px', value: (i: TaLateEarlyRule) => yesNoText(i.applyOnHoliday), render: (i: TaLateEarlyRule) => yesNo(i.applyOnHoliday) },
  ],
  defaults: (i: TaLateEarlyRule | null) => ({
    allowLateInMinutes: i?.allowLateInMinutes ?? 0,
    allowEarlyOutMinutes: i?.allowEarlyOutMinutes ?? 0,
    basedOnShiftEndPoints: i?.basedOnShiftEndPoints ?? true,
    applyOnHoliday: i?.applyOnHoliday ?? false,
  }),
  toPayload: (v) => ({
    allowLateInMinutes: toInt(v.allowLateInMinutes),
    allowEarlyOutMinutes: toInt(v.allowEarlyOutMinutes),
    basedOnShiftEndPoints: Boolean(v.basedOnShiftEndPoints),
    applyOnHoliday: Boolean(v.applyOnHoliday),
  }),
  Section: LateEarlyRuleFields,
});

const generalRules = defineCatalog<TaGeneralRule>({
  key: 'general-rules',
  label: 'Quy tắc chung',
  shortLabel: 'Quy tắc chung',
  createLabel: 'Thêm quy tắc chung',
  codeExample: 'GEN_STD',
  description: 'Làm tròn giờ công, cách quy công và quy tắc tính OT.',
  columns: [
    {
      key: 'rounding',
      label: 'Làm tròn giờ công',
      width: '150px',
      value: (i: TaGeneralRule) => (i.workingRoundingMinutes > 0 ? `${i.workingRoundingMinutes} phút · ${ROUNDING_FORMULA_LABELS[i.workingRoundingFormula] ?? ''}` : 'Không'),
      render: (i: TaGeneralRule) =>
        i.workingRoundingMinutes > 0 ? mono(`${i.workingRoundingMinutes} phút · ${ROUNDING_FORMULA_LABELS[i.workingRoundingFormula] ?? ''}`) : muted('Không'),
    },
    {
      key: 'mode',
      label: 'Quy công',
      width: '120px',
      value: (i: TaGeneralRule) => CARD_COUNT_MODE_LABELS[i.cardCountMode] ?? i.cardCountMode,
      render: (i: TaGeneralRule) => (
        <CardCountModeBadge mode={i.cardCountMode} suffix={i.cardCountMode === 'Threshold' ? ` (${i.thresholds?.length ?? 0} bậc)` : undefined} />
      ),
    },
    { key: 'decimals', label: 'Số lẻ', width: '70px', align: 'right', value: (i: TaGeneralRule) => i.cardCountDecimals, render: (i: TaGeneralRule) => mono(i.cardCountDecimals) },
    { key: 'ot', label: 'OT tối thiểu / block', width: '150px', value: (i: TaGeneralRule) => `${i.otMinimumMinutes} / ${i.otBlockMinutes} phút`, render: (i: TaGeneralRule) => mono(`${i.otMinimumMinutes} / ${i.otBlockMinutes} phút`) },
  ],
  defaults: (i: TaGeneralRule | null) => ({
    workingRoundingMinutes: i?.workingRoundingMinutes ?? 0,
    workingRoundingFormula: String(i?.workingRoundingFormula ?? 1),
    cardCountDecimals: i?.cardCountDecimals ?? 2,
    cardCountRoundingFormula: String(i?.cardCountRoundingFormula ?? 1),
    halfCardCountRounding: i?.halfCardCountRounding ?? false,
    otMinimumMinutes: i?.otMinimumMinutes ?? 0,
    otBlockMinutes: i?.otBlockMinutes ?? 0,
    otRoundingFormula: String(i?.otRoundingFormula ?? 2),
    cardCountMode: i?.cardCountMode ?? 'Ratio',
    thresholds: (i?.thresholds ?? []).map((t) => ({ minMinutes: t.minMinutes, cardCount: t.cardCount })),
    cardCountIfMissingLog: i?.cardCountIfMissingLog ?? '',
  }),
  toPayload: (v) => ({
    workingRoundingMinutes: toInt(v.workingRoundingMinutes),
    workingRoundingFormula: toInt(v.workingRoundingFormula, 1),
    cardCountDecimals: toInt(v.cardCountDecimals, 2),
    cardCountRoundingFormula: toInt(v.cardCountRoundingFormula, 1),
    halfCardCountRounding: Boolean(v.halfCardCountRounding),
    otMinimumMinutes: toInt(v.otMinimumMinutes),
    otBlockMinutes: toInt(v.otBlockMinutes),
    otRoundingFormula: toInt(v.otRoundingFormula, 2),
    cardCountMode: v.cardCountMode,
    thresholds:
      v.cardCountMode === 'Threshold'
        ? ((v.thresholds ?? []) as { minMinutes: unknown; cardCount: unknown }[]).map((t) => ({
            minMinutes: toInt(t.minMinutes),
            cardCount: toNumberOrNull(t.cardCount) ?? 0,
          }))
        : null,
    cardCountIfMissingLog: toNumberOrNull(v.cardCountIfMissingLog),
  }),
  validate: (v) => {
    if (v.cardCountMode !== 'Threshold') return {};
    const err = validateThresholds(v.thresholds ?? []);
    return err ? { thresholds: err } : {};
  },
  Section: GeneralRuleFields,
});

const otScaleSets = defineCatalog<TaOtScaleSet>({
  key: 'ot-scale-sets',
  label: 'Bộ hệ số OT',
  shortLabel: 'Hệ số OT',
  createLabel: 'Thêm bộ hệ số OT',
  codeExample: 'OT_BLLD',
  description: 'Mức OT1 – OT10 theo loại ngày (thường / nghỉ tuần / lễ) và ngày / đêm, kèm % hệ số.',
  columns: [
    {
      key: 'lines',
      label: 'Mức OT',
      minWidth: '320px',
      value: (i: TaOtScaleSet) =>
        [...(i.lines ?? [])]
          .sort((x, y) => x.otIndex - y.otIndex)
          .map((l) => `OT${l.otIndex} ${formatNumberVi(l.ratePercent)}%`)
          .join(' · '),
      render: (i: TaOtScaleSet) => {
        if (!i.lines?.length) return muted('—');
        const lines = [...i.lines].sort((x, y) => x.otIndex - y.otIndex);
        const describe = (l: TaOtScaleSet['lines'][number]) =>
          `OT${l.otIndex} ${formatNumberVi(l.ratePercent)}% — ${l.name} (${DAY_TYPE_LABELS[l.dayType]}${l.isNight ? ', ban đêm' : ', ban ngày'})`;
        return (
          // Một hàng (hàng lưới cao cố định): tràn thì cắt, tooltip của ô giữ toàn bộ các mức.
          <div className="flex flex-nowrap gap-1 overflow-hidden" title={lines.map(describe).join(' · ')}>
            {lines.map((l) => (
              <span
                key={l.otIndex}
                className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <strong>OT{l.otIndex}</strong>
                <span className="tabular-nums">{formatNumberVi(l.ratePercent)}%</span>
              </span>
            ))}
          </div>
        );
      },
    },
  ],
  defaults: (i: TaOtScaleSet | null) => ({
    lines: (i?.lines ?? [{ otIndex: 1, name: 'OT ngày thường', dayType: 'Workday', isNight: false, ratePercent: 150 }]).map(
      (l): OtLineFormRow => ({ otIndex: String(l.otIndex), name: l.name, dayType: l.dayType, isNight: l.isNight, ratePercent: l.ratePercent })
    ),
  }),
  toPayload: (v) => ({
    lines: (v.lines ?? []).map((l: OtLineFormRow) => ({
      otIndex: toInt(l.otIndex),
      name: String(l.name ?? '').trim(),
      dayType: l.dayType,
      isNight: Boolean(l.isNight),
      ratePercent: toNumberOrNull(l.ratePercent) ?? 0,
    })),
  }),
  validate: (v) => {
    const err = validateOtLines(v.lines ?? []);
    return err ? { lines: err } : {};
  },
  Section: OtScaleLinesEditor,
});

const shifts = defineCatalog<TaShift>({
  key: 'shifts',
  label: 'Ca làm việc',
  shortLabel: 'Ca',
  createLabel: 'Thêm ca làm việc',
  codeExample: 'HC_0817',
  description: 'Ca gồm các khoảng làm việc / nghỉ / OT tính từ 00:00 của ngày công; ca qua đêm dùng mốc "hôm sau".',
  columns: [
    {
      key: 'time',
      label: 'Giờ ca',
      width: '170px',
      value: (i: TaShift) => formatOffsetRange(i.startOffsetMinutes, i.endOffsetMinutes),
      render: (i: TaShift) => mono(formatOffsetRange(i.startOffsetMinutes, i.endOffsetMinutes) || '—'),
    },
    { key: 'card', label: 'Công', width: '70px', align: 'right', value: (i: TaShift) => i.shiftCardCount, render: (i: TaShift) => mono(formatNumberVi(i.shiftCardCount)) },
    { key: 'theory', label: 'Giờ chuẩn', width: '120px', value: (i: TaShift) => Math.round((i.theoryNonOtMinutes / 60) * 100) / 100, render: (i: TaShift) => <span className="text-xs text-slate-700 dark:text-slate-200">{formatDuration(i.theoryNonOtMinutes)}</span> },
    {
      key: 'rules',
      label: 'Quy tắc',
      width: '200px',
      value: (i: TaShift) => [i.logRuleCode, i.lateEarlyRuleCode, i.generalRuleCode].filter(Boolean).join(' · '),
      render: (i: TaShift) => {
        const codes = [i.logRuleCode, i.lateEarlyRuleCode, i.generalRuleCode].filter(Boolean);
        return codes.length ? <span className="truncate font-mono text-xs text-slate-600 dark:text-slate-300" title={codes.join(' · ')}>{codes.join(' · ')}</span> : muted('—');
      },
    },
    { key: 'ot', label: 'Hệ số OT', width: '110px', value: (i: TaShift) => i.otScaleSetCode ?? '', render: (i: TaShift) => (i.otScaleSetCode ? mono(i.otScaleSetCode) : muted('—')) },
    {
      key: 'exempt',
      label: 'Miễn chấm',
      width: '100px',
      value: (i: TaShift) => (i.isAttendanceExempt ? 'Miễn chấm' : ''),
      render: (i: TaShift) => (i.isAttendanceExempt ? <StatusBadge status="AttendanceExempt" label="Miễn chấm" tone="warning" size="sm" /> : muted('—')),
    },
  ],
  defaults: (i: TaShift | null) => ({
    description: i?.description ?? '',
    shiftCardCount: i?.shiftCardCount ?? 1,
    isAttendanceExempt: i?.isAttendanceExempt ?? false,
    logRuleId: i?.logRuleId ?? NONE_OPTION,
    lateEarlyRuleId: i?.lateEarlyRuleId ?? NONE_OPTION,
    generalRuleId: i?.generalRuleId ?? NONE_OPTION,
    otScaleSetId: i?.otScaleSetId ?? NONE_OPTION,
    periods: i?.periods?.length
      ? [...i.periods].sort((a, b) => a.seq - b.seq).map(periodToRow)
      : [
          newPeriodRow({ startTime: '08:00', endTime: '12:00' }),
          newPeriodRow({ startTime: '12:00', endTime: '13:00', isWorking: false, useForCardCount: false, isRequired: false }),
          newPeriodRow({ startTime: '13:00', endTime: '17:00' }),
        ],
  }),
  toPayload: (v) => ({
    description: String(v.description ?? '').trim() || null,
    shiftCardCount: toNumberOrNull(v.shiftCardCount) ?? 0,
    isAttendanceExempt: Boolean(v.isAttendanceExempt),
    logRuleId: refOrNull(v.logRuleId),
    lateEarlyRuleId: refOrNull(v.lateEarlyRuleId),
    generalRuleId: refOrNull(v.generalRuleId),
    otScaleSetId: refOrNull(v.otScaleSetId),
    periods: toPeriodPayload((v.periods ?? []).map((r: ShiftPeriodRow) => rowToPeriodInput(r))),
  }),
  validate: (v) => {
    const issues = validateShiftPeriods((v.periods ?? []).map((r: ShiftPeriodRow) => rowToPeriodInput(r)), {
      shiftCardCount: toNumberOrNull(v.shiftCardCount) ?? 0,
      otScaleSetSelected: Boolean(refOrNull(v.otScaleSetId)),
    });
    return issues.length ? { periods: 'Khoảng thời gian của ca chưa hợp lệ — xem lỗi bên dưới từng khoảng.' } : {};
  },
  Section: ShiftFields,
});

const dailyPatterns = defineCatalog<TaDailyPattern>({
  key: 'daily-patterns',
  label: 'Mẫu ngày',
  shortLabel: 'Mẫu ngày',
  createLabel: 'Thêm mẫu ngày',
  codeExample: 'D_HC',
  description: 'Một ngày làm việc gồm một ca, hoặc ngày nghỉ (không có ca).',
  columns: [
    {
      key: 'shift',
      label: 'Ca',
      minWidth: '200px',
      value: (i: TaDailyPattern) => (i.shiftId ? [i.shiftCode, i.shiftName].filter(Boolean).join(' — ') : 'Ngày nghỉ'),
      render: (i: TaDailyPattern) =>
        i.shiftId ? (
          <span className="truncate text-xs text-slate-700 dark:text-slate-200" title={i.shiftName ?? undefined}>
            <span className="font-mono font-semibold">{i.shiftCode}</span>
            {i.shiftName ? <span className="text-slate-500 dark:text-slate-400"> — {i.shiftName}</span> : null}
          </span>
        ) : (
          <OffDayBadge label="Ngày nghỉ" />
        ),
    },
    { key: 'time', label: 'Giờ', width: '170px', value: (i: TaDailyPattern) => (i.shiftId ? formatOffsetRange(i.startOffsetMinutes, i.endOffsetMinutes) : ''), render: (i: TaDailyPattern) => (i.shiftId ? mono(formatOffsetRange(i.startOffsetMinutes, i.endOffsetMinutes) || '—') : muted('—')) },
    { key: 'card', label: 'Công', width: '70px', align: 'right', value: (i: TaDailyPattern) => i.shiftCardCount ?? '', render: (i: TaDailyPattern) => (i.shiftCardCount != null ? mono(formatNumberVi(i.shiftCardCount)) : muted('—')) },
    { key: 'required', label: 'Bắt buộc đi làm', width: '130px', value: (i: TaDailyPattern) => yesNoText(i.requiredOneShift), render: (i: TaDailyPattern) => yesNo(i.requiredOneShift) },
  ],
  defaults: (i: TaDailyPattern | null) => ({
    shiftId: i ? i.shiftId ?? NONE_OPTION : '',
    requiredOneShift: i?.requiredOneShift ?? true,
  }),
  toPayload: (v) => {
    const shiftId = refOrNull(v.shiftId);
    return { shiftId, requiredOneShift: shiftId ? Boolean(v.requiredOneShift) : false };
  },
  Section: DailyPatternFields,
});

const weeklyPatterns = defineCatalog<TaWeeklyPattern>({
  key: 'weekly-patterns',
  label: 'Mẫu tuần',
  shortLabel: 'Mẫu tuần',
  createLabel: 'Thêm mẫu tuần',
  codeExample: 'W_T2T6',
  description: 'Mẫu ngày cho từng thứ trong tuần; dùng để gán lịch cho nhân viên / đơn vị.',
  columns: [
    {
      key: 'week',
      label: 'Tuần (T2 → CN)',
      minWidth: '540px',
      value: (i: TaWeeklyPattern) => WEEK_DAY_CODE_FIELDS.map((f) => i[f]).join(' · '),
      render: (i: TaWeeklyPattern) => <WeekChips item={i} />,
    },
    { key: 'workingDays', label: 'Ngày làm', width: '90px', align: 'center', value: (i: TaWeeklyPattern) => i.workingDayCount, render: (i: TaWeeklyPattern) => mono(i.workingDayCount) },
  ],
  defaults: (i: TaWeeklyPattern | null) =>
    Object.fromEntries(WEEK_DAY_FIELDS.map((f) => [f, i?.[f] ?? ''])),
  toPayload: (v) => Object.fromEntries(WEEK_DAY_FIELDS.map((f) => [f, v[f] || null])),
  Section: WeeklyPatternFields,
});

const leaveTypes = defineCatalog<TaLeaveType>({
  key: 'leave-types',
  label: 'Loại nghỉ',
  shortLabel: 'Loại nghỉ',
  createLabel: 'Thêm loại nghỉ',
  codeExample: 'AL',
  description: 'Loại nghỉ dùng cho đơn nghỉ: hưởng lương, trừ quỹ phép, đơn vị đăng ký.',
  columns: [
    {
      key: 'payType',
      label: 'Hưởng lương',
      width: '120px',
      value: (i: TaLeaveType) => LEAVE_PAY_TYPE_LABELS[i.payType] ?? i.payType,
      render: (i: TaLeaveType) => <LeavePayTypeBadge payType={i.payType} />,
    },
    { key: 'deduct', label: 'Trừ phép', width: '90px', value: (i: TaLeaveType) => yesNoText(i.deductBalance), render: (i: TaLeaveType) => yesNo(i.deductBalance) },
    { key: 'compOff', label: 'Trừ sổ bù', width: '96px', value: (i: TaLeaveType) => yesNoText(i.debitsCompOff), render: (i: TaLeaveType) => yesNo(i.debitsCompOff) },
    {
      key: 'units',
      label: 'Đơn vị',
      width: '150px',
      value: (i: TaLeaveType) => [i.allowDay && 'Ngày', i.allowHalfDay && 'Nửa ngày', i.allowHour && 'Giờ'].filter(Boolean).join(' · '),
      render: (i: TaLeaveType) => (
        <span className="text-xs text-slate-700 dark:text-slate-200">{[i.allowDay && 'Ngày', i.allowHalfDay && 'Nửa ngày', i.allowHour && 'Giờ'].filter(Boolean).join(' · ') || '—'}</span>
      ),
    },
    { key: 'attach', label: 'Đính kèm', width: '90px', value: (i: TaLeaveType) => yesNoText(i.requiresAttachment), render: (i: TaLeaveType) => yesNo(i.requiresAttachment) },
    { key: 'max', label: 'Tối đa/đơn', width: '100px', value: (i: TaLeaveType) => i.maxDaysPerRequest ?? '', render: (i: TaLeaveType) => (i.maxDaysPerRequest != null ? mono(`${formatNumberVi(i.maxDaysPerRequest)} ngày`) : muted('—')) },
    { key: 'order', label: 'TT', width: '60px', value: (i: TaLeaveType) => i.orderIndex, render: (i: TaLeaveType) => mono(i.orderIndex) },
  ],
  defaults: (i: TaLeaveType | null) => ({
    payType: i?.payType ?? 'Paid',
    deductBalance: i?.deductBalance ?? false,
    debitsCompOff: i?.debitsCompOff ?? false,
    allowDay: i?.allowDay ?? true,
    allowHalfDay: i?.allowHalfDay ?? true,
    allowHour: i?.allowHour ?? false,
    requiresAttachment: i?.requiresAttachment ?? false,
    maxDaysPerRequest: i?.maxDaysPerRequest ?? '',
    orderIndex: i?.orderIndex ?? 0,
  }),
  toPayload: (v) => ({
    payType: v.payType,
    deductBalance: v.payType === 'Paid' ? Boolean(v.deductBalance) : false,
    debitsCompOff: v.payType === 'Paid' && !v.deductBalance ? Boolean(v.debitsCompOff) : false,
    allowDay: Boolean(v.allowDay),
    allowHalfDay: Boolean(v.allowHalfDay),
    allowHour: Boolean(v.allowHour),
    requiresAttachment: Boolean(v.requiresAttachment),
    maxDaysPerRequest: toNumberOrNull(v.maxDaysPerRequest),
    orderIndex: toInt(v.orderIndex),
  }),
  validate: (v) => {
    const errors: Record<string, string> = {};
    if (!v.allowDay && !v.allowHalfDay && !v.allowHour) errors.allowDay = 'Phải cho phép ít nhất một đơn vị (ngày / nửa ngày / giờ).';
    if (v.deductBalance && v.payType !== 'Paid') errors.payType = 'Chỉ loại nghỉ có lương mới được trừ quỹ phép.';
    if (v.debitsCompOff && v.payType !== 'Paid') errors.payType = 'Chỉ loại nghỉ có lương mới được trừ sổ nghỉ bù.';
    return errors;
  },
  Section: LeaveTypeFields,
});

export const TA_CATALOGS: TaCatalogDef[] = [
  shifts,
  dailyPatterns,
  weeklyPatterns,
  logRules,
  lateEarlyRules,
  generalRules,
  otScaleSets,
  leaveTypes,
];

export const getTaCatalogDef = (key: TaCatalogKey): TaCatalogDef => TA_CATALOGS.find((c) => c.key === key) ?? TA_CATALOGS[0];

