/**
 * Phân tích nhanh "Hồ sơ du học 360°" từ dữ liệu sẵn có trên client:
 * - Mức độ sẵn sàng hồ sơ (readiness) + danh sách việc cần làm
 * - Tình trạng hiệu lực giấy tờ (đặc biệt hộ chiếu ≥ 6 tháng cho visa)
 * Thuần hàm (pure) để dễ kiểm thử, không phụ thuộc React.
 */
import { parseUtcDate } from '@/lib/utils';
import type {
  AddIdentificationPayload,
  StudentApplicationListItemDto,
  StudentDetailDto,
  StudentIdentificationDto,
} from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Hộ chiếu cần còn hạn tối thiểu 6 tháng tính tới ngày nộp visa. */
export const PASSPORT_MIN_VALID_DAYS = 183;
/** Ngưỡng cảnh báo "sắp hết hạn" cho các giấy tờ khác. */
export const ID_EXPIRING_SOON_DAYS = 90;

export type ExpiryState = 'none' | 'valid' | 'expiring' | 'expired';

export interface ExpiryInfo {
  state: ExpiryState;
  /** Số ngày còn lại (âm nếu đã hết hạn). undefined nếu không có hạn. */
  daysLeft?: number;
  label: string;
}

export function daysUntil(dateIso: string | undefined, now: Date = new Date()): number | undefined {
  if (!dateIso) return undefined;
  const t = new Date(dateIso).getTime();
  if (Number.isNaN(t)) return undefined;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.floor((t - startOfToday) / DAY_MS);
}

export function formatDuration(days: number): string {
  const abs = Math.abs(days);
  if (abs >= 365) {
    const y = Math.floor(abs / 365);
    const m = Math.floor((abs % 365) / 30);
    return m > 0 ? `${y} năm ${m} tháng` : `${y} năm`;
  }
  if (abs >= 60) return `${Math.floor(abs / 30)} tháng`;
  return `${abs} ngày`;
}

export function getExpiryInfo(ident: StudentIdentificationDto, now: Date = new Date()): ExpiryInfo {
  const daysLeft = daysUntil(ident.expiryDate, now);
  if (daysLeft === undefined) return { state: 'none', label: 'Không thời hạn' };
  if (daysLeft < 0) return { state: 'expired', daysLeft, label: `Đã hết hạn ${formatDuration(daysLeft)}` };
  const threshold = ident.idType === 'Passport' ? PASSPORT_MIN_VALID_DAYS : ID_EXPIRING_SOON_DAYS;
  if (daysLeft < threshold) {
    return { state: 'expiring', daysLeft, label: `Còn ${formatDuration(daysLeft)}` };
  }
  return { state: 'valid', daysLeft, label: `Còn ${formatDuration(daysLeft)}` };
}

export const ID_TYPE_LABELS: Record<string, string> = {
  CitizenId: 'Căn cước công dân (CCCD)',
  Passport: 'Hộ chiếu (Passport)',
  BirthCertificate: 'Giấy khai sinh',
  StudentId: 'Thẻ học sinh / sinh viên',
};

/** Vai trò của Party (cột `RoleType`). Mã chưa có nhãn hiện nguyên mã. */
export const PARTY_ROLE_LABELS: Record<string, string> = {
  Student: 'Học viên',
  Parent: 'Phụ huynh',
  Sponsor: 'Người bảo lãnh',
  Employee: 'Nhân viên',
  Salesman: 'Nhân viên tư vấn',
  Teacher: 'Giáo viên',
  ProcessingOfficer: 'Cán bộ xử lý hồ sơ',
  Manager: 'Quản lý',
  Accountant: 'Kế toán',
};

export const RELATIONSHIP_LABELS: Record<string, string> = {
  Father: 'Bố đẻ',
  Mother: 'Mẹ đẻ',
  Guardian: 'Người giám hộ',
  Sponsor: 'Người bảo trợ tài chính',
  Spouse: 'Vợ / Chồng',
  Other: 'Khác',
};

export function getGenderLabel(gender?: string): string | undefined {
  if (!gender) return undefined;
  const g = gender.toLowerCase();
  if (g === 'male' || g === 'm' || g === 'nam') return 'Nam';
  if (g === 'female' || g === 'f' || g === 'nữ' || g === 'nu') return 'Nữ';
  if (g === 'other') return 'Khác';
  return gender;
}

export function getAge(dateOfBirth?: string, now: Date = new Date()): number | undefined {
  if (!dateOfBirth) return undefined;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return undefined;
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age >= 0 ? age : undefined;
}

/** Viết tắt tên kiểu Việt Nam: chữ cái đầu của họ + tên (Nguyễn Văn An → NA). */
export function getInitials(fullName?: string, fallback = 'HV'): string {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Ngày dạng dd/MM/yyyy (Rule 25). `toLocaleDateString('vi-VN')` mặc định cho ra "5/6/2005" — thiếu số 0 đầu. */
export function formatDateVi(dateIso?: string): string {
  if (!dateIso) return '—';
  const d = new Date(dateIso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Ngày (dd/MM/yyyy, giờ địa phương) của một MỐC THỜI GIAN UTC từ API (createdAtUtc, updatedAtUtc…).
 * Backend trả DateTime UTC không kèm `Z`; dùng formatDateVi sẽ hiểu nhầm là giờ địa phương -> lệch ngày
 * với bản ghi tạo từ 00:00–06:59 sáng giờ VN (QA 22/11/2026 — BUG-TZ-02).
 */
export function formatUtcDateVi(utcIso?: string | null): string {
  const d = parseUtcDate(utcIso);
  return d ? d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
}

// ---------------------------------------------------------------------------
// Readiness
// ---------------------------------------------------------------------------

export type DossierQuickAction =
  | 'addIdentification'
  | 'addRelationship'
  | 'createApplication'
  | 'openApplications'
  | 'openChecklist'
  | 'openIdentifications';

export interface ReadinessCheck {
  id: string;
  label: string;
  hint: string;
  done: boolean;
  /** Mức nghiêm trọng khi chưa đạt. */
  severity: 'critical' | 'warning' | 'info';
  action?: { type: DossierQuickAction; label: string };
}

export interface DossierAlert {
  id: string;
  tone: 'danger' | 'warning';
  title: string;
  description: string;
  action?: { type: DossierQuickAction; label: string };
}

export interface DossierInsights {
  checks: ReadinessCheck[];
  score: number; // 0..100
  doneCount: number;
  alerts: DossierAlert[];
  primaryPhone?: string;
  primaryEmail?: string;
  passport?: StudentIdentificationDto;
  checklistTotals: { total: number; verified: number; percent: number };
}

function pickPrimaryContact(student: StudentDetailDto, type: 'Phone' | 'Email'): string | undefined {
  const list = student.contactMethods.filter((c) => c.contactType?.toLowerCase().includes(type.toLowerCase()));
  return (list.find((c) => c.isPrimary) || list[0])?.value;
}

/** Tiến độ checklist theo mẫu của học viên (PO-2): số hạng mục được tính và số hạng mục Đạt. */
export interface StudentChecklistProgress {
  countedItems?: number | null;
  passedItems?: number | null;
}

export function buildDossierInsights(
  student: StudentDetailDto,
  applications: StudentApplicationListItemDto[] | undefined,
  now: Date = new Date(),
  /** Checklist theo mẫu của học viên; `undefined` = chưa tải / không có quyền xem; `null` = chưa áp checklist. */
  studentChecklist?: StudentChecklistProgress | null
): DossierInsights {
  const apps = applications ?? [];
  const primaryPhone = pickPrimaryContact(student, 'Phone');
  const primaryEmail = pickPrimaryContact(student, 'Email');

  const passports = student.identifications
    .filter((i) => i.idType === 'Passport')
    .sort((a, b) => (daysUntil(b.expiryDate, now) ?? 1e9) - (daysUntil(a.expiryDate, now) ?? 1e9));
  const passport = passports[0];
  const passportInfo = passport ? getExpiryInfo(passport, now) : undefined;
  const hasCitizenId = student.identifications.some((i) => i.idType === 'CitizenId');

  const rels = student.relationships.filter((r) => r.isActive !== false);
  const hasSponsor = rels.some((r) => r.isFinancialSponsor);
  const hasEmergency = rels.some((r) => r.isEmergencyContact);

  const activeApps = apps.filter((a) => a.status !== 'Withdrawn' && a.status !== 'Rejected');
  // PO-2 (06/12/2026): một checklist theo mẫu cho mỗi học viên. Checklist cũ gắn từng hồ sơ du học chỉ còn
  // để tra cứu; chỉ dùng số của nó khi không đọc được checklist theo mẫu (thiếu quyền student.directory.view).
  const useStudentChecklist = studentChecklist !== undefined;
  const total = useStudentChecklist
    ? studentChecklist?.countedItems ?? 0
    : activeApps.reduce((s, a) => s + (a.totalChecklistItems || 0), 0);
  const verified = useStudentChecklist
    ? studentChecklist?.passedItems ?? 0
    : activeApps.reduce((s, a) => s + (a.verifiedChecklistItems || 0), 0);
  const checklistPercent = total > 0 ? Math.round((verified / total) * 100) : 0;

  const missingPersonal = [
    !student.dateOfBirth && 'ngày sinh',
    !student.gender && 'giới tính',
  ].filter(Boolean) as string[];

  const checks: ReadinessCheck[] = [
    {
      id: 'personal',
      label: 'Thông tin nhân thân',
      hint: missingPersonal.length ? `Thiếu ${missingPersonal.join(', ')}` : 'Đủ họ tên, ngày sinh, giới tính',
      done: missingPersonal.length === 0 && !!student.fullName,
      severity: 'warning',
    },
    {
      id: 'contact',
      label: 'Liên hệ của học viên',
      hint: primaryPhone || primaryEmail ? [primaryPhone, primaryEmail].filter(Boolean).join(' · ') : 'Chưa có SĐT / email',
      done: !!(primaryPhone || primaryEmail),
      severity: 'warning',
    },
    {
      id: 'citizenId',
      label: 'Căn cước công dân',
      hint: hasCitizenId ? 'Đã lưu CCCD' : 'Cần để đối soát nhân thân',
      done: hasCitizenId,
      severity: 'warning',
      action: hasCitizenId ? undefined : { type: 'addIdentification', label: 'Thêm CCCD' },
    },
    {
      id: 'passport',
      label: 'Hộ chiếu còn hạn ≥ 6 tháng',
      hint: !passport
        ? 'Chưa có hộ chiếu'
        : passportInfo?.state === 'expired'
          ? passportInfo.label
          : passportInfo?.state === 'expiring'
            ? `${passportInfo.label} — cần gia hạn trước khi nộp visa`
            : passportInfo?.label || 'Hợp lệ',
      done: !!passport && (passportInfo?.state === 'valid' || passportInfo?.state === 'none'),
      severity: 'critical',
      action: { type: 'addIdentification', label: passport ? 'Cập nhật' : 'Thêm hộ chiếu' },
    },
    {
      id: 'sponsor',
      label: 'Người bảo trợ tài chính',
      hint: hasSponsor ? 'Đã xác định người bảo lãnh' : 'Bắt buộc khi chứng minh tài chính',
      done: hasSponsor,
      severity: 'critical',
      action: hasSponsor ? undefined : { type: 'addRelationship', label: 'Thêm' },
    },
    {
      id: 'emergency',
      label: 'Liên hệ khẩn cấp',
      hint: hasEmergency ? 'Đã có người liên hệ SOS' : 'Chưa có người liên hệ khi khẩn cấp',
      done: hasEmergency,
      severity: 'warning',
      action: hasEmergency ? undefined : { type: 'addRelationship', label: 'Thêm' },
    },
    {
      id: 'application',
      label: 'Mở hồ sơ du học',
      hint: activeApps.length ? `${activeApps.length} hồ sơ đang xử lý` : 'Chưa có hồ sơ theo kỳ tuyển sinh',
      done: activeApps.length > 0,
      severity: 'critical',
      action: activeApps.length ? undefined : { type: 'createApplication', label: 'Mở hồ sơ' },
    },
    {
      id: 'checklist',
      label: 'Giấy tờ checklist đã đạt',
      hint: total > 0 ? `${verified}/${total} hạng mục đạt (${checklistPercent}%)` : 'Chưa áp checklist',
      done: total > 0 && verified >= total,
      severity: 'info',
      action: useStudentChecklist
        ? total === 0 || verified < total
          ? { type: 'openChecklist', label: total === 0 ? 'Áp checklist' : 'Xem checklist' }
          : undefined
        : total > 0 && verified < total
          ? { type: 'openApplications', label: 'Thẩm định' }
          : undefined,
    },
  ];

  const doneCount = checks.filter((c) => c.done).length;
  // Trọng số: critical 2, còn lại 1 — để hộ chiếu/bảo trợ/hồ sơ tác động mạnh hơn.
  const weight = (c: ReadinessCheck) => (c.severity === 'critical' ? 2 : 1);
  const totalWeight = checks.reduce((s, c) => s + weight(c), 0);
  const doneWeight = checks.filter((c) => c.done).reduce((s, c) => s + weight(c), 0);
  const score = Math.round((doneWeight / totalWeight) * 100);

  const alerts: DossierAlert[] = [];
  if (passport && passportInfo?.state === 'expired') {
    alerts.push({
      id: 'passport-expired',
      tone: 'danger',
      title: 'Hộ chiếu đã hết hạn',
      description: `Hộ chiếu ${passport.idNumber} hết hạn ngày ${formatDateVi(passport.expiryDate)}. Không thể nộp visa.`,
      action: { type: 'addIdentification', label: 'Cập nhật hộ chiếu' },
    });
  } else if (passport && passportInfo?.state === 'expiring') {
    alerts.push({
      id: 'passport-expiring',
      tone: 'warning',
      title: 'Hộ chiếu còn dưới 6 tháng',
      description: `Hộ chiếu ${passport.idNumber} hết hạn ngày ${formatDateVi(passport.expiryDate)} (${passportInfo.label.toLowerCase()}).`,
      action: { type: 'addIdentification', label: 'Cập nhật hộ chiếu' },
    });
  }
  for (const ident of student.identifications) {
    if (ident.idType === 'Passport') continue;
    const info = getExpiryInfo(ident, now);
    if (info.state === 'expired') {
      alerts.push({
        id: `id-expired-${ident.id}`,
        tone: 'warning',
        title: `${ID_TYPE_LABELS[ident.idType] || ident.idType} đã hết hạn`,
        description: `Số ${ident.idNumber} hết hạn ngày ${formatDateVi(ident.expiryDate)}.`,
        action: { type: 'openIdentifications', label: 'Xem giấy tờ' },
      });
    }
  }

  return {
    checks,
    score,
    doneCount,
    alerts,
    primaryPhone,
    primaryEmail,
    passport,
    checklistTotals: { total, verified, percent: checklistPercent },
  };
}

// ---------------------------------------------------------------------------
// Application status
// ---------------------------------------------------------------------------

export type ApplicationStatusGroup = 'active' | 'accepted' | 'closed';

// PO-3 (06/12/2026): trạng thái hồ sơ du học là kết quả xét tuyển; kết quả visa nằm ở hồ sơ visa riêng.
export const APPLICATION_STATUS_META: Record<
  string,
  { label: string; group: ApplicationStatusGroup; className: string; step: number }
> = {
  Draft: { label: 'Bản nháp', group: 'active', step: 0, className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  Submitted: { label: 'Đã nộp hồ sơ', group: 'active', step: 1, className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900' },
  UnderReview: { label: 'Đang xét tuyển', group: 'active', step: 2, className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900' },
  Accepted: { label: 'Trường chấp thuận', group: 'accepted', step: 3, className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900' },
  Rejected: { label: 'Bị từ chối', group: 'closed', step: 3, className: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900' },
  Withdrawn: { label: 'Đã rút hồ sơ', group: 'closed', step: -1, className: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
};

export const APPLICATION_STEPS = ['Nháp', 'Đã nộp', 'Xét tuyển', 'Kết quả'];

export function getApplicationStatusMeta(status: string) {
  return (
    APPLICATION_STATUS_META[status] || {
      label: status,
      group: 'active' as const,
      step: 0,
      className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    }
  );
}

/**
 * Body API `POST /parties/{id}/identifications` (AddPartyIdentificationRequest: identificationType,
 * identificationNumber, issueDate, expiryDate, issuingAuthority). Form dùng tên idType/idNumber/issuePlace —
 * gửi thẳng khiến API luôn trả 400 "Loại giấy tờ không được để trống" (QA 22/11/2026 — BUG-ID-03).
 */
export function toAddIdentificationRequest(p: AddIdentificationPayload) {
  return {
    identificationType: p.idType,
    identificationNumber: p.idNumber.trim(),
    issueDate: p.issueDate || null,
    expiryDate: p.expiryDate || null,
    issuingAuthority: p.issuePlace?.trim() || null,
  };
}
