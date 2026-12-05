/**
 * Hàm thuần cho FEAT-15 (B2): đếm ngược SLA trên danh sách lead, dải SLA trang lead, chính sách, nhóm phân bổ, báo cáo vi phạm.
 * Có kiểm thử: __tests__/slaHelpers.test.ts.
 */
import type { StatusTone } from '@/components/common/StatusBadge';
import type { PriorityTier } from './types';
import type {
  CrmAssignmentPoolDto,
  CrmAssignmentPoolMemberDto,
  CrmLeadSlaDto,
  CrmSlaPolicyDto,
  CrmSlaViolationRowDto,
  SaveCrmAssignmentPoolRequest,
} from './slaTypes';

export const SLA_TIERS: readonly PriorityTier[] = ['Hot', 'Warm', 'Cold'];
/** Giá trị mặc định BR-CRM-004 / 006 (dùng khi API chưa trả dòng mặc định). */
export const SLA_DEFAULT_MINUTES: Record<PriorityTier, number> = { Hot: 15, Warm: 120, Cold: 1440 };
export const SLA_DEFAULT_RECLAIM = 120;
export const SLA_DEFAULT_WARN = '50,80';
/** Ngưỡng cảnh báo trên danh sách: còn < 20% thời gian hoặc < 30 phút. */
export const SLA_WARN_FRACTION = 0.2;
export const SLA_WARN_MS = 30 * 60 * 1000;
export const MAX_SLA_MINUTES = 60 * 24 * 30;
export const WIP_MIN = 1;
export const WIP_MAX = 1000;

// ------------------------------------------------------------------ thời gian

/** ISO từ backend: DateTime không có hậu tố múi giờ là UTC. Trả mili-giây hoặc null. */
export const parseUtcMs = (value?: string | null): number | null => {
  if (!value) return null;
  const iso = /T\d{2}:\d{2}/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? `${value}Z` : value;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
};

/** Số phút (làm việc) → "2 giờ 15 phút" / "15 phút" / "24 giờ". null/âm → "—". */
export const formatMinutesVi = (minutes?: number | null): string => {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return '—';
  const m = Math.round(minutes);
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} giờ ${r} phút` : `${h} giờ`;
};

/** Thời lượng ms → "2h 05m" / "45m" / "3 ngày 4h" (đếm ngược trên lưới). */
export const formatDurationShort = (ms: number): string => {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h ? `${d} ngày ${h}h` : `${d} ngày`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m`;
};

// ------------------------------------------------------------------ chip SLA trên danh sách lead

export interface SlaRowLike {
  slaState?: string | null;
  slaDeadlineUtc?: string | null;
  assignedAtUtc?: string | null;
  isSlaBreached?: boolean;
}

export interface SlaChipView {
  kind: 'none' | 'running' | 'warning' | 'breached';
  tone: StatusTone;
  label: string;
  title: string;
  /** Mili-giây còn lại theo giờ đồng hồ (âm = đã quá hạn); null khi không chạy SLA. */
  remainingMs: number | null;
}

/**
 * Chip SLA theo giờ đồng hồ tới `slaDeadlineUtc` (backend tính hạn theo giờ làm việc; đếm ngược ở đây là giờ thực).
 * Running → "Còn …" (xanh; vàng khi còn < 20% hoặc < 30 phút); Breached / đã qua hạn → đỏ "Quá hạn"; null → "—".
 */
export const slaChipView = (row: SlaRowLike, nowMs: number): SlaChipView => {
  const deadline = parseUtcMs(row.slaDeadlineUtc);
  const remainingMs = deadline == null ? null : deadline - nowMs;
  if (row.slaState === 'Breached' || (row.slaState === 'Running' && remainingMs != null && remainingMs <= 0)) {
    const over = remainingMs != null && remainingMs < 0 ? ` ${formatDurationShort(-remainingMs)}` : '';
    return { kind: 'breached', tone: 'danger', label: 'Quá hạn', title: `Quá hạn phản hồi lần đầu${over}`, remainingMs };
  }
  if (row.slaState !== 'Running' || remainingMs == null) {
    return { kind: 'none', tone: 'neutral', label: '—', title: 'Lead không chạy SLA phản hồi', remainingMs: null };
  }
  const assigned = parseUtcMs(row.assignedAtUtc);
  const total = assigned != null && deadline != null ? deadline - assigned : null;
  const lowFraction = total != null && total > 0 && remainingMs / total < SLA_WARN_FRACTION;
  const warn = lowFraction || remainingMs < SLA_WARN_MS;
  return {
    kind: warn ? 'warning' : 'running',
    tone: warn ? 'warning' : 'success',
    label: `Còn ${formatDurationShort(remainingMs)}`,
    title: 'Thời gian còn lại tới hạn phản hồi lần đầu (giờ đồng hồ; hạn được tính theo giờ làm việc)',
    remainingMs,
  };
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Khoá sắp xếp / giá trị sao chép của cột SLA: hạn theo giờ máy "yyyy-MM-dd HH:mm" (chuỗi so sánh được);
 * lead không chạy SLA → "Không áp dụng" (xếp sau khi tăng dần, giống backend).
 */
export const slaSortKey = (row: SlaRowLike): string => {
  const deadline = parseUtcMs(row.slaDeadlineUtc);
  if (deadline == null || (row.slaState !== 'Running' && row.slaState !== 'Breached')) return 'Không áp dụng';
  const d = new Date(deadline);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

// ------------------------------------------------------------------ dải SLA trang lead

export const LEAD_SLA_STATE_META: Record<string, { label: string; tone: StatusTone }> = {
  Running: { label: 'Đang chạy SLA', tone: 'info' },
  Met: { label: 'Đã phản hồi', tone: 'success' },
  Breached: { label: 'Quá hạn SLA', tone: 'danger' },
  None: { label: 'Không áp dụng', tone: 'neutral' },
};

export const getLeadSlaStateMeta = (state?: string | null) => LEAD_SLA_STATE_META[state ?? 'None'] ?? { label: state ?? '—', tone: 'neutral' as StatusTone };

/** Dải SLA chỉ hiện khi lead có SLA (state khác None và có hạn). */
export const shouldShowSlaStrip = (sla?: Pick<CrmLeadSlaDto, 'state' | 'slaDeadlineUtc'> | null): boolean =>
  Boolean(sla && sla.state && sla.state !== 'None' && sla.slaDeadlineUtc);

/** % thời gian làm việc đã dùng (0..100). Breached → 100; Met / thiếu dữ liệu → null. */
export const slaElapsedPercent = (sla: Pick<CrmLeadSlaDto, 'state' | 'remainingWorkingMinutes' | 'totalWorkingMinutes'>): number | null => {
  if (sla.state === 'Breached') return 100;
  if (sla.state !== 'Running') return null;
  const total = sla.totalWorkingMinutes ?? 0;
  if (total <= 0 || sla.remainingWorkingMinutes == null) return null;
  const used = ((total - Math.max(0, sla.remainingWorkingMinutes)) / total) * 100;
  return Math.max(0, Math.min(100, Math.round(used)));
};

/** Màu thanh tiến độ: đỏ khi quá hạn, vàng khi đã dùng ≥ 80% (mốc cảnh báo mặc định), còn lại xanh. */
export const slaProgressTone = (state: string, elapsed: number | null): StatusTone => {
  if (state === 'Breached') return 'danger';
  if (state === 'Met') return 'success';
  if (elapsed != null && elapsed >= 80) return 'warning';
  return 'info';
};

// ------------------------------------------------------------------ chính sách SLA

/** "50, 80" → [50, 80]; trả null khi sai định dạng / ngoài 1..99 / không tăng dần. */
export const parseWarnPercents = (raw?: string | null): number[] | null => {
  const parts = (raw ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  if (!parts.length) return [];
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 1 || n > 99) return null;
    if (nums.length && n <= nums[nums.length - 1]) return null;
    nums.push(n);
  }
  return nums;
};

export const formatWarnPercents = (raw?: string | null): string => {
  const list = parseWarnPercents(raw);
  if (list === null) return raw || '—';
  return list.length ? list.map((n) => `${n}%`).join(' · ') : 'Không cảnh báo';
};

export interface SlaPolicyRow {
  /** 'default' cho dòng mặc định hệ thống (id = key, dùng làm khoá dòng lưới). */
  id: string;
  key: string;
  businessUnitId: string | null;
  businessUnitName: string;
  isSystem: boolean;
  tiers: Partial<Record<PriorityTier, CrmSlaPolicyDto>>;
}

/** Pivot chính sách: một dòng / khối (mặc định hệ thống đứng đầu), cột Hot / Warm / Cold. */
export const buildPolicyMatrix = (policies: CrmSlaPolicyDto[]): SlaPolicyRow[] => {
  const map = new Map<string, SlaPolicyRow>();
  map.set('default', { id: 'default', key: 'default', businessUnitId: null, businessUnitName: 'Mặc định hệ thống', isSystem: true, tiers: {} });
  for (const p of policies) {
    const key = p.businessUnitId ?? 'default';
    let row = map.get(key);
    if (!row) {
      row = { id: key, key, businessUnitId: p.businessUnitId ?? null, businessUnitName: p.businessUnitName || 'Khối', isSystem: false, tiers: {} };
      map.set(key, row);
    }
    if ((SLA_TIERS as readonly string[]).includes(p.priorityTier)) row.tiers[p.priorityTier] = p;
  }
  const rows = Array.from(map.values());
  return [rows[0], ...rows.slice(1).sort((a, b) => a.businessUnitName.localeCompare(b.businessUnitName, 'vi'))];
};

/** Chính sách đang áp dụng cho một mức của khối: ghi đè đang bật → mặc định hệ thống → giá trị trong code. */
export const effectivePolicy = (matrix: SlaPolicyRow[], businessUnitId: string | null, tier: PriorityTier): CrmSlaPolicyDto => {
  const own = businessUnitId ? matrix.find((r) => r.businessUnitId === businessUnitId)?.tiers[tier] : undefined;
  if (own && own.isActive) return own;
  const def = matrix.find((r) => r.isSystem)?.tiers[tier];
  return (
    def ?? {
      id: null,
      businessUnitId: null,
      priorityTier: tier,
      firstResponseMinutes: SLA_DEFAULT_MINUTES[tier],
      warnAtPercents: SLA_DEFAULT_WARN,
      reclaimAfterMinutes: SLA_DEFAULT_RECLAIM,
      isActive: true,
      isDefaultInCode: true,
    }
  );
};

export interface SlaPolicyTierForm {
  tier: PriorityTier;
  /** true khi khối đã có dòng riêng cho mức này (hoặc là mặc định hệ thống). */
  exists: boolean;
  id: string | null;
  rowVersion: string | null;
  firstResponseMinutes: string;
  warnAtPercents: string;
  reclaimEnabled: boolean;
  reclaimAfterMinutes: string;
  isActive: boolean;
}

export const policyToTierForm = (tier: PriorityTier, own: CrmSlaPolicyDto | undefined, fallback: CrmSlaPolicyDto): SlaPolicyTierForm => {
  const src = own ?? fallback;
  return {
    tier,
    exists: Boolean(own),
    id: own?.id ?? null,
    rowVersion: own?.rowVersion ?? null,
    firstResponseMinutes: String(src.firstResponseMinutes),
    warnAtPercents: src.warnAtPercents ?? '',
    reclaimEnabled: src.reclaimAfterMinutes != null,
    reclaimAfterMinutes: String(src.reclaimAfterMinutes ?? SLA_DEFAULT_RECLAIM),
    isActive: own ? own.isActive : true,
  };
};

const intIn = (raw: string, min: number, max: number): number | null => {
  if (!/^\s*\d+\s*$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
};

export const validateTierForm = (f: SlaPolicyTierForm): Record<string, string> => {
  const e: Record<string, string> = {};
  if (intIn(f.firstResponseMinutes, 1, MAX_SLA_MINUTES) == null) e.firstResponseMinutes = `Nhập số phút từ 1 đến ${MAX_SLA_MINUTES.toLocaleString('vi-VN')}`;
  if (parseWarnPercents(f.warnAtPercents) === null) e.warnAtPercents = 'Các số % từ 1–99, tăng dần, phân tách dấu phẩy (vd. 50,80)';
  if (f.reclaimEnabled && intIn(f.reclaimAfterMinutes, 1, MAX_SLA_MINUTES) == null) e.reclaimAfterMinutes = 'Nhập số phút làm việc hợp lệ';
  return e;
};

export const buildPolicyRequest = (businessUnitId: string | null, f: SlaPolicyTierForm): CrmSlaPolicyDto => ({
  id: f.id,
  businessUnitId,
  priorityTier: f.tier,
  firstResponseMinutes: Number(f.firstResponseMinutes),
  warnAtPercents: (parseWarnPercents(f.warnAtPercents) ?? []).join(','),
  reclaimAfterMinutes: f.reclaimEnabled ? Number(f.reclaimAfterMinutes) : null,
  isActive: f.isActive,
  rowVersion: f.rowVersion,
});

/** So sánh để biết mức nào cần lưu (chỉ gửi mức đã đổi — mức chưa đổi tiếp tục kế thừa mặc định). */
export const tierFormKey = (f: SlaPolicyTierForm) =>
  JSON.stringify([f.firstResponseMinutes.trim(), (parseWarnPercents(f.warnAtPercents) ?? [f.warnAtPercents]).join(','), f.reclaimEnabled, f.reclaimEnabled ? f.reclaimAfterMinutes.trim() : '', f.isActive]);

// ------------------------------------------------------------------ nhóm phân bổ

export interface PoolFormValue {
  code: string;
  name: string;
  businessUnitId: string;
  branchId: string;
  programId: string;
  wipLimit: string;
  isActive: boolean;
  members: CrmAssignmentPoolMemberDto[];
}

export const EMPTY_POOL: PoolFormValue = { code: '', name: '', businessUnitId: '', branchId: '', programId: '', wipLimit: '50', isActive: true, members: [] };

export const poolToForm = (p: CrmAssignmentPoolDto): PoolFormValue => ({
  code: p.code,
  name: p.name,
  businessUnitId: p.businessUnitId,
  branchId: p.branchId ?? '',
  programId: p.programId ?? '',
  wipLimit: String(p.wipLimit),
  isActive: p.isActive,
  members: (p.members ?? []).map((m) => ({ userId: m.userId, fullName: m.fullName, isActive: m.isActive, openLeadCount: m.openLeadCount ?? 0 })),
});

export const normalizePoolCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 50);

export const validatePool = (f: PoolFormValue): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!f.code.trim()) e.code = 'Nhập mã nhóm';
  if (!f.name.trim()) e.name = 'Nhập tên nhóm';
  if (!f.businessUnitId) e.businessUnitId = 'Chọn khối';
  if (intIn(f.wipLimit, WIP_MIN, WIP_MAX) == null) e.wipLimit = `Giới hạn WIP từ ${WIP_MIN} đến ${WIP_MAX}`;
  if (f.isActive && !f.members.some((m) => m.isActive)) e.members = 'Nhóm đang hoạt động cần ít nhất một thành viên đang nhận lead';
  return e;
};

export const buildPoolRequest = (f: PoolFormValue, id?: string | null, rowVersion?: string | null): SaveCrmAssignmentPoolRequest => ({
  id: id ?? null,
  code: normalizePoolCode(f.code),
  name: f.name.trim(),
  businessUnitId: f.businessUnitId,
  branchId: f.branchId || null,
  programId: f.programId || null,
  wipLimit: Number(f.wipLimit),
  isActive: f.isActive,
  members: f.members.map((m) => ({ userId: m.userId, isActive: m.isActive })),
  rowVersion: rowVersion ?? null,
});

/** Đổi chỗ thành viên lên (-1) / xuống (+1) trong thứ tự vòng tròn; ngoài biên → giữ nguyên. */
export const moveMember = <T>(list: T[], index: number, dir: -1 | 1): T[] => {
  const to = index + dir;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
};

/** Thêm thành viên cuối danh sách (bỏ qua nếu đã có). */
export const addMember = (list: CrmAssignmentPoolMemberDto[], user: { userId: string; fullName?: string | null }): CrmAssignmentPoolMemberDto[] =>
  list.some((m) => m.userId === user.userId) ? list : [...list, { userId: user.userId, fullName: user.fullName, isActive: true, openLeadCount: 0 }];

/** Phạm vi áp dụng của nhóm: "Khối · Chi nhánh · Chương trình". */
export const poolScopeLabel = (p: Pick<CrmAssignmentPoolDto, 'businessUnitName' | 'branchName' | 'programName'>) =>
  [p.businessUnitName, p.branchName ?? 'Mọi chi nhánh', p.programName ?? 'Mọi chương trình'].filter(Boolean).join(' · ');

// ------------------------------------------------------------------ báo cáo vi phạm

export interface ViolationRowView extends CrmSlaViolationRowDto {
  /** = userId (khoá dòng lưới). */
  id: string;
  /** 0..100, null khi chưa được giao lead nào. */
  breachRate: number | null;
}

export const breachRate = (r: Pick<CrmSlaViolationRowDto, 'assignedCount' | 'breachedCount'>): number | null =>
  r.assignedCount > 0 ? Math.round((r.breachedCount / r.assignedCount) * 1000) / 10 : null;

/** Tỷ lệ vi phạm: ≥ 20% đỏ, ≥ 5% vàng, còn lại xanh. */
export const breachRateTone = (rate: number | null): StatusTone => (rate == null ? 'neutral' : rate >= 20 ? 'danger' : rate >= 5 ? 'warning' : 'success');

/** Sắp xếp: tỷ lệ vi phạm giảm dần → số vi phạm → tên. */
export const buildViolationRows = (rows: CrmSlaViolationRowDto[]): ViolationRowView[] =>
  rows
    .map((r) => ({ ...r, id: r.userId, breachRate: breachRate(r) }))
    .sort((a, b) => (b.breachRate ?? -1) - (a.breachRate ?? -1) || b.breachedCount - a.breachedCount || (a.fullName ?? '').localeCompare(b.fullName ?? '', 'vi'));

export const violationTotals = (rows: CrmSlaViolationRowDto[]) => {
  const t = rows.reduce((s, r) => ({ assigned: s.assigned + r.assignedCount, breached: s.breached + r.breachedCount, reclaimed: s.reclaimed + r.reclaimedCount }), {
    assigned: 0,
    breached: 0,
    reclaimed: 0,
  });
  return { ...t, rate: breachRate({ assignedCount: t.assigned, breachedCount: t.breached }) };
};

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Khoảng mặc định của báo cáo: 7 ngày gần nhất (gồm hôm nay), theo giờ máy người xem. */
export const defaultViolationRange = (now = new Date()): { fromDate: string; toDate: string } => {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  return { fromDate: ymd(from), toDate: ymd(now) };
};

// ------------------------------------------------------------------ lỗi

export const slaErrorMessage = (err: unknown, fallback = 'Thao tác không thành công.'): string => {
  const e = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string; details?: { message?: string }[] };
  switch (e.code) {
    case 'DUPLICATE_CODE':
      return e.message || 'Mã nhóm phân bổ đã tồn tại.';
    case 'CONCURRENCY_CONFLICT':
      return 'Dữ liệu đã được người khác cập nhật. Tải lại bản mới nhất rồi thử lại.';
    case 'FORBIDDEN':
      return e.message || 'Bạn không có quyền cấu hình SLA ở phạm vi này (cần crm.sla.manage).';
    case 'VALIDATION_ERROR': {
      const first = e.details?.find((d) => d?.message)?.message;
      return first || e.message || 'Dữ liệu chưa hợp lệ.';
    }
    default:
      return e.message || fallback;
  }
};
