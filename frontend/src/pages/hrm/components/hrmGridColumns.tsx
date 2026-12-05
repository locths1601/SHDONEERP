import React from 'react';
import { formatUtcDateTime } from '@/lib/utils';
import {
  CONTRACT_STATUS_LABELS, EMPLOYMENT_STATUS_LABELS, HRM_EVENT_LABELS, PACKAGE_STATUS_LABELS, packageDisplayStatus, statusLabel,
} from '@/lib/hrmLabels';
import { STATUS_LABELS as ACTION_STATUS_LABELS } from '@/features/hrm-actions/api';
import type { EmployeeAsOfDateDto, EnterpriseCompensationItem, EnterpriseContractItem, EnterpriseLifecycleEventItem } from '../../../types/employee';
import { Dash, type FixedColumn, type GridColumn, daysUntil, durationText, formatDay, todayIso, vnd } from './columns';
import { StatusBadge } from '@/components/common/StatusBadge';
import { HrmStatusBadge } from '@/features/hrm-shared/HrmStatusBadge';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

/**
 * Lưới HRM: mỗi cột đúng MỘT trường thông tin (không gộp 2 thông tin vào một ô) để đọc, sắp xếp và xuất dữ liệu dễ.
 * Người dùng bật / tắt cột ở nút "Cột".
 */

const Pill: React.FC<{ map: typeof CONTRACT_STATUS_LABELS; code?: string | null }> = ({ map, code }) => <HrmStatusBadge map={map} code={code} />;

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : '');
const text = (v?: string | number | null) => (v == null || v === '' ? <Dash /> : <span>{v}</span>);
const wrapText = (v?: string | null, width = 'max-w-[260px]') =>
  v ? <div className={`${width} truncate`} title={v}>{v}</div> : <Dash />;
const mono = (v?: string | null) => (v ? <span className="whitespace-nowrap font-mono text-2xs">{v}</span> : <Dash />);
const date = (v?: string | null) => (v ? <span className="whitespace-nowrap tabular-nums">{formatDay(v)}</span> : <Dash />);
const money = (n?: number | null) => <span className="whitespace-nowrap font-mono tabular-nums">{vnd(n)}</span>;
/** Tên nhân viên trên lưới: Tên · MÃ NV · nút liên hệ nhanh (quy ước HRM). */
const person = (employeeId: string, fullName: string, code: string) =>
  <EmployeeNameTag employeeId={employeeId} name={fullName} code={code} className="whitespace-nowrap" />;

// ================================================================== Hợp đồng & Phụ lục

/** Còn bao nhiêu ngày đến hết hạn — HĐ đã chấm dứt chỉ tính khi chưa qua ngày làm việc cuối. */
const contractRemaining = (c: EnterpriseContractItem, today: string) => {
  if (!c.effectiveTo || ['Cancelled', 'Draft'].includes(c.status)) return null;
  const left = daysUntil(c.effectiveTo, today);
  return c.status === 'Terminated' && left < 0 ? null : left;
};

export const CONTRACT_FIRST: FixedColumn<EnterpriseContractItem> = {
  label: 'Số hợp đồng', sortKey: 'number', sortValue: (c) => c.contractNumber,
  render: (c) => <span className="whitespace-nowrap font-mono font-bold text-blue-700 dark:text-sky-400">{c.contractNumber}</span>,
};

export const CONTRACT_COLUMNS: GridColumn<EnterpriseContractItem>[] = [
  { id: 'employeeCode', label: 'Mã NV', defaultVisible: false, sortKey: 'employeeCode', sortValue: (c) => c.employeeCode, render: (c) => mono(c.employeeCode) },
  { id: 'employeeName', label: 'Họ tên', defaultVisible: true, sortKey: 'employee', sortValue: (c) => c.employeeFullName, render: (c) => person(c.employeeId, c.employeeFullName, c.employeeCode) },
  { id: 'jobTitle', label: 'Vị trí', defaultVisible: false, sortKey: 'jobTitle', sortValue: (c) => c.jobTitle, render: (c) => wrapText(c.jobTitle, 'max-w-[200px]') },
  { id: 'department', label: 'Đơn vị', defaultVisible: true, sortKey: 'department', sortValue: (c) => c.department, render: (c) => wrapText(c.department, 'max-w-[200px]') },
  { id: 'legalEntity', label: 'Pháp nhân', defaultVisible: false, sortKey: 'legalEntity', sortValue: (c) => c.legalEntityName, render: (c) => wrapText(c.legalEntityName) },
  { id: 'branch', label: 'Nơi làm việc', defaultVisible: false, sortKey: 'branch', sortValue: (c) => c.branchName, render: (c) => text(c.branchName || 'Trụ sở chính') },
  {
    id: 'type', label: 'Loại hợp đồng', defaultVisible: true, sortKey: 'type', sortValue: (c) => c.contractTypeName ?? c.contractType,
    render: (c) => <span className="whitespace-nowrap rounded bg-slate-100 px-2 py-0.5 text-2xs font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">{c.contractTypeName ?? c.contractType}</span>,
  },
  { id: 'signDate', label: 'Ngày ký', defaultVisible: true, sortKey: 'signDate', sortValue: (c) => day(c.signDate), render: (c) => date(c.signDate) },
  { id: 'from', label: 'Hiệu lực từ', defaultVisible: true, sortKey: 'from', sortValue: (c) => day(c.effectiveFrom), render: (c) => date(c.effectiveFrom) },
  {
    id: 'to', label: 'Hiệu lực đến', defaultVisible: true, sortKey: 'to', sortValue: (c) => day(c.effectiveTo) || '9999',
    render: (c) => (c.effectiveTo ? date(c.effectiveTo) : <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">Không thời hạn</span>),
  },
  {
    id: 'duration', label: 'Thời hạn', defaultVisible: false,
    render: (c) => (c.effectiveTo ? <span className="whitespace-nowrap tabular-nums">{durationText(c.effectiveFrom, c.effectiveTo)}</span> : <Dash />),
  },
  {
    id: 'remaining', label: 'Còn lại', defaultVisible: true, sortKey: 'remaining', align: 'right',
    sortValue: (c) => (contractRemaining(c, new Date().toLocaleDateString('en-CA')) == null ? null : day(c.effectiveTo)),
    render: (c, today) => {
      const left = contractRemaining(c, today);
      if (left == null) return <Dash />;
      if (left < 0) return <span className="whitespace-nowrap text-xs font-medium tabular-nums text-rose-600 dark:text-rose-400">quá {-left} ngày</span>;
      if (day(c.effectiveFrom) > today) return <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">chưa đến ngày</span>;
      return <span className={`whitespace-nowrap tabular-nums ${left <= 30 ? 'font-semibold text-amber-700 dark:text-amber-400' : ''}`}>{left} ngày</span>;
    },
  },
  { id: 'amendmentCount', label: 'Số phụ lục', defaultVisible: true, sortKey: 'amendments', sortValue: (c) => c.amendmentCount, align: 'center', render: (c) => <span className="tabular-nums">{c.amendmentCount ?? 0}</span> },
  { id: 'latestAmendment', label: 'Phụ lục mới nhất', defaultVisible: false, sortKey: 'latestAmendment', sortValue: (c) => c.latestAmendmentNumber, render: (c) => mono(c.latestAmendmentNumber) },
  { id: 'latestAmendmentFrom', label: 'Hiệu lực phụ lục mới nhất', defaultVisible: false, sortKey: 'latestAmendmentFrom', sortValue: (c) => day(c.latestAmendmentFrom), render: (c) => date(c.latestAmendmentFrom) },
  { id: 'signer', label: 'Người đại diện ký', defaultVisible: false, sortKey: 'signer', sortValue: (c) => c.signerRepresentativeName, render: (c) => text(c.signerRepresentativeName) },
  {
    id: 'file', label: 'File đã ký', defaultVisible: false, sortKey: 'file', sortValue: (c) => (c.hasSignedFile ? 1 : 0), align: 'center',
    render: (c) => (c.hasSignedFile ? <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Đã tải</span> : <span className="text-xs text-slate-400">Chưa có</span>),
  },
  { id: 'decisionType', label: 'Loại quyết định', defaultVisible: false, sortKey: 'decisionType', sortValue: (c) => c.decisionTypeName, render: (c) => text(c.decisionTypeName ?? 'Ký trực tiếp') },
  { id: 'decisionNumber', label: 'Số quyết định', defaultVisible: false, sortKey: 'decisionNumber', sortValue: (c) => c.decisionNumber, render: (c) => mono(c.decisionNumber) },
  { id: 'notes', label: 'Ghi chú', defaultVisible: false, render: (c) => wrapText(c.notes) },
  { id: 'created', label: 'Ngày tạo', defaultVisible: false, sortKey: 'created', sortValue: (c) => c.createdAtUtc, render: (c) => <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(c.createdAtUtc)}</span> },
  {
    id: 'updated', label: 'Cập nhật lần cuối', defaultVisible: false, sortKey: 'updated', sortValue: (c) => c.updatedAtUtc,
    render: (c) => (c.updatedAtUtc ? <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(c.updatedAtUtc)}</span> : <Dash />),
  },
];

export const CONTRACT_STATUS: FixedColumn<EnterpriseContractItem> = {
  label: 'Trạng thái', sortKey: 'status', sortValue: (c) => statusLabel(CONTRACT_STATUS_LABELS, c.status).label, align: 'center',
  render: (c) => <Pill map={CONTRACT_STATUS_LABELS} code={c.status} />,
};

// ================================================================== Lương & Đãi ngộ

export const COMPENSATION_FIRST: FixedColumn<EnterpriseCompensationItem> = {
  label: 'Họ tên', sortKey: 'employee', sortValue: (p) => p.employeeFullName, render: (p) => person(p.employeeId, p.employeeFullName, p.employeeCode),
};

export const COMPENSATION_COLUMNS: GridColumn<EnterpriseCompensationItem>[] = [
  { id: 'employeeCode', label: 'Mã NV', defaultVisible: false, sortKey: 'employeeCode', sortValue: (p) => p.employeeCode, render: (p) => mono(p.employeeCode) },
  { id: 'jobTitle', label: 'Vị trí', defaultVisible: false, sortKey: 'jobTitle', sortValue: (p) => p.jobTitle, render: (p) => wrapText(p.jobTitle, 'max-w-[200px]') },
  { id: 'department', label: 'Đơn vị', defaultVisible: true, sortKey: 'department', sortValue: (p) => p.department, render: (p) => wrapText(p.department, 'max-w-[200px]') },
  { id: 'legalEntity', label: 'Pháp nhân', defaultVisible: false, sortKey: 'legalEntity', sortValue: (p) => p.legalEntityName, render: (p) => wrapText(p.legalEntityName) },
  { id: 'package', label: 'Ghi chú / đợt lương', defaultVisible: true, sortKey: 'package', sortValue: (p) => p.packageName, render: (p) => wrapText(p.packageName, 'max-w-[240px]') },
  { id: 'base', label: 'Lương cơ bản', defaultVisible: true, sortKey: 'base', sortValue: (p) => p.baseSalary, align: 'right', render: (p) => money(p.baseSalary) },
  { id: 'allowance', label: 'Phụ cấp / tháng', defaultVisible: true, sortKey: 'allowance', sortValue: (p) => p.monthlyAllowance, align: 'right', render: (p) => money(p.monthlyAllowance) },
  {
    id: 'total', label: 'Tổng thu nhập', defaultVisible: true, sortKey: 'total', sortValue: (p) => p.totalGrossAmount, align: 'right',
    render: (p) => <span className="whitespace-nowrap font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{vnd(p.totalGrossAmount)}</span>,
  },
  { id: 'insurance', label: 'Lương đóng BHXH', defaultVisible: true, sortKey: 'insurance', sortValue: (p) => p.insuranceSalary, align: 'right', render: (p) => money(p.insuranceSalary) },
  {
    id: 'insuranceOverridden', label: 'BHXH nhập tay', defaultVisible: false, sortKey: 'insuranceOverridden', sortValue: (p) => (p.insuranceSalaryOverridden ? 1 : 0), align: 'center',
    render: (p) => text(p.insuranceSalaryOverridden ? 'Có' : 'Không'),
  },
  { id: 'from', label: 'Hiệu lực từ', defaultVisible: true, sortKey: 'from', sortValue: (p) => day(p.effectiveFrom), render: (p) => date(p.effectiveFrom) },
  {
    id: 'to', label: 'Hiệu lực đến', defaultVisible: true, sortKey: 'to', sortValue: (p) => day(p.effectiveTo) || '9999',
    render: (p, today) => (p.effectiveTo ? date(p.effectiveTo)
      : <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">{day(p.effectiveFrom) > today ? 'Không thời hạn' : 'Nay'}</span>),
  },
  {
    id: 'sourceContract', label: 'HĐ căn cứ', defaultVisible: true, sortKey: 'sourceContract', sortValue: (p) => p.sourceContractNumber,
    render: (p) => (p.sourceContractNumber ? mono(p.sourceContractNumber) : <span className="whitespace-nowrap text-xs text-amber-700 dark:text-amber-400">Chưa gắn HĐ</span>),
  },
  { id: 'sourceAmendment', label: 'Phụ lục căn cứ', defaultVisible: false, sortKey: 'sourceAmendment', sortValue: (p) => p.sourceAmendmentNumber, render: (p) => mono(p.sourceAmendmentNumber) },
  { id: 'decisionType', label: 'Loại quyết định', defaultVisible: false, sortKey: 'decisionType', sortValue: (p) => p.decisionTypeName, render: (p) => text(p.decisionTypeName) },
  { id: 'decisionNumber', label: 'Số quyết định', defaultVisible: false, sortKey: 'decisionNumber', sortValue: (p) => p.decisionNumber, render: (p) => mono(p.decisionNumber) },
  { id: 'components', label: 'Số khoản', defaultVisible: false, sortKey: 'components', sortValue: (p) => p.componentCount, align: 'center', render: (p) => text(p.componentCount ?? 0) },
  { id: 'reason', label: 'Lý do thay đổi', defaultVisible: false, render: (p) => wrapText(p.changeReason, 'max-w-[320px]') },
  { id: 'approvalDate', label: 'Ngày duyệt', defaultVisible: false, sortKey: 'approvalDate', sortValue: (p) => day(p.approvalDate), render: (p) => date(p.approvalDate) },
  { id: 'approvedBy', label: 'Người duyệt', defaultVisible: false, sortKey: 'approvedBy', sortValue: (p) => p.approvedByName, render: (p) => text(p.approvedByName) },
  { id: 'created', label: 'Ngày tạo', defaultVisible: false, sortKey: 'created', sortValue: (p) => p.createdAtUtc, render: (p) => <span className="whitespace-nowrap">{formatUtcDateTime(p.createdAtUtc)}</span> },
];


export const COMPENSATION_STATUS: FixedColumn<EnterpriseCompensationItem> = {
  label: 'Trạng thái', sortKey: 'status', align: 'center',
  sortValue: (p) => statusLabel(PACKAGE_STATUS_LABELS, packageDisplayStatus(p, todayIso())).label,
  render: (p) => <Pill map={PACKAGE_STATUS_LABELS} code={packageDisplayStatus(p, todayIso())} />,
};

// ================================================================== Tra cứu theo ngày

export const ASOF_FIRST: FixedColumn<EmployeeAsOfDateDto> = {
  label: 'Họ tên', sortKey: 'employee', sortValue: (r) => r.fullName, render: (r) => person(r.employeeId, r.fullName, r.employeeCode),
};

export const ASOF_COLUMNS: GridColumn<EmployeeAsOfDateDto>[] = [
  { id: 'employeeCode', label: 'Mã NV', defaultVisible: false, sortKey: 'employeeCode', sortValue: (r) => r.employeeCode, render: (r) => mono(r.employeeCode) },
  { id: 'legalEntity', label: 'Pháp nhân tại thời điểm đó', defaultVisible: true, sortKey: 'legalEntity', sortValue: (r) => r.legalEntityName, render: (r) => wrapText(r.legalEntityName) },
  { id: 'department', label: 'Phòng ban', defaultVisible: true, sortKey: 'department', sortValue: (r) => r.departmentName, render: (r) => wrapText(r.departmentName, 'max-w-[220px]') },
  { id: 'team', label: 'Tổ / nhóm', defaultVisible: false, sortKey: 'team', sortValue: (r) => r.teamName, render: (r) => text(r.teamName) },
  { id: 'position', label: 'Chức danh / Vị trí', defaultVisible: true, sortKey: 'position', sortValue: (r) => r.positionTitle, render: (r) => wrapText(r.positionTitle, 'max-w-[220px]') },
  { id: 'grade', label: 'Bậc', defaultVisible: false, sortKey: 'grade', sortValue: (r) => r.jobGrade, render: (r) => text(r.jobGrade) },
  { id: 'manager', label: 'Quản lý trực tiếp', defaultVisible: true, sortKey: 'manager', sortValue: (r) => r.reportingManagerFullName, render: (r) => text(r.reportingManagerFullName) },
  {
    id: 'contract', label: 'Loại HĐ tại ngày đó', defaultVisible: true, sortKey: 'contract', sortValue: (r) => r.contractTypeName,
    render: (r) => (r.contractTypeName
      ? <span className="whitespace-nowrap rounded bg-slate-100 px-2 py-0.5 text-2xs font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">{r.contractTypeName}</span>
      : <span className="whitespace-nowrap text-2xs text-slate-400">Chưa có HĐ</span>),
  },
  { id: 'assignmentFrom', label: 'Phân công từ', defaultVisible: true, sortKey: 'assignmentFrom', sortValue: (r) => day(r.effectiveFrom), render: (r) => date(r.effectiveFrom) },
  {
    id: 'assignmentTo', label: 'Phân công đến', defaultVisible: true, sortKey: 'assignmentTo', sortValue: (r) => day(r.effectiveTo) || '9999',
    render: (r) => (r.effectiveTo ? date(r.effectiveTo) : <span className="text-slate-500">Nay</span>),
  },
];

export const ASOF_STATUS: FixedColumn<EmployeeAsOfDateDto> = {
  label: 'Trạng thái', sortKey: 'status', sortValue: (r) => statusLabel(EMPLOYMENT_STATUS_LABELS, r.employmentStatus).label, align: 'center',
  render: (r) => <Pill map={EMPLOYMENT_STATUS_LABELS} code={r.employmentStatus} />,
};

// ================================================================== Sổ cái biến động

export const EVENT_COLUMNS: GridColumn<EnterpriseLifecycleEventItem>[] = [
  { id: 'employeeCode', label: 'Mã NV', defaultVisible: false, sortKey: 'employeeCode', sortValue: (e) => e.employeeCode, render: (e) => mono(e.employeeCode) },
  { id: 'employeeName', label: 'Họ tên', defaultVisible: true, sortKey: 'employee', sortValue: (e) => e.employeeFullName, render: (e) => person(e.employeeId, e.employeeFullName, e.employeeCode) },
  { id: 'department', label: 'Phòng ban', defaultVisible: false, sortKey: 'department', sortValue: (e) => e.department, render: (e) => wrapText(e.department, 'max-w-[200px]') },
  { id: 'jobTitle', label: 'Chức danh', defaultVisible: false, sortKey: 'jobTitle', sortValue: (e) => e.jobTitle, render: (e) => wrapText(e.jobTitle, 'max-w-[200px]') },
  { id: 'legalEntity', label: 'Pháp nhân', defaultVisible: true, sortKey: 'legalEntity', sortValue: (e) => e.legalEntityName, render: (e) => wrapText(e.legalEntityName) },
  { id: 'effective', label: 'Ngày hiệu lực', defaultVisible: true, sortKey: 'effective', sortValue: (e) => day(e.effectiveDate), render: (e) => date(e.effectiveDate) },
  { id: 'decisionType', label: 'Loại quyết định', defaultVisible: true, sortKey: 'decisionType', sortValue: (e) => e.decisionTypeName, render: (e) => text(e.decisionTypeName) },
  { id: 'decisionNumber', label: 'Số quyết định', defaultVisible: true, sortKey: 'decisionNumber', sortValue: (e) => e.decisionNumber, render: (e) => mono(e.decisionNumber) },
  {
    id: 'actionStatus', label: 'Trạng thái quyết định', defaultVisible: false, sortKey: 'actionStatus', sortValue: (e) => e.actionStatus,
    render: (e) => {
      const s = e.actionStatus ? ACTION_STATUS_LABELS[e.actionStatus as keyof typeof ACTION_STATUS_LABELS] : undefined;
      return e.actionStatus ? <StatusBadge status={e.actionStatus} label={s?.label ?? e.actionStatus} tone={s?.variant ?? 'neutral'} size="sm" /> : <Dash />;
    },
  },
  { id: 'reason', label: 'Lý do / Diễn giải', defaultVisible: true, render: (e) => wrapText(e.reason || e.actionSummary, 'max-w-[360px]') },
  {
    id: 'actorName', label: 'Người ghi nhận', defaultVisible: true, sortKey: 'actor', sortValue: (e) => e.actorFullName ?? e.actorUsername,
    render: (e) => text(e.actorFullName ?? e.actorUsername ?? 'Hệ thống'),
  },
  { id: 'actorUsername', label: 'Tài khoản ghi nhận', defaultVisible: false, sortKey: 'actorUsername', sortValue: (e) => e.actorUsername, render: (e) => mono(e.actorUsername) },
  { id: 'created', label: 'Ghi nhận lúc', defaultVisible: false, sortKey: 'created', sortValue: (e) => e.createdAtUtc, render: (e) => <span className="whitespace-nowrap">{formatUtcDateTime(e.createdAtUtc)}</span> },
];

export const eventLabel = (code: string) => HRM_EVENT_LABELS[code] ?? code;
