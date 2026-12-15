/** Module Quản lý công việc (TASK) — khớp DTO backend ShdOneErp.Application.Modules.WorkTasks. */

export const TASK_PERMISSIONS = {
  view: 'task.item.view',
  create: 'task.item.create',
  edit: 'task.item.edit',
  delete: 'task.item.delete',
  approve: 'task.item.approve',
  manage: 'task.item.manage',
  reportView: 'task.report.view',
  configManage: 'task.config.manage',
} as const;

export type TaskStatus = 'Todo' | 'InProgress' | 'Blocked' | 'InReview' | 'PendingApproval' | 'Done' | 'Cancelled';
export type TaskPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type TaskSession = 'AllDay' | 'Morning' | 'Afternoon';
export type RelationRole = 'PrimaryContact' | 'SecondaryContact' | 'Related';
export type RecurrenceFrequency = 'Daily' | 'Weekly' | 'Monthly';
export type TaskView = 'mine' | 'assigned' | 'involved' | 'review' | 'approve' | 'team' | 'all';

export const STATUS_LABELS: Record<TaskStatus, string> = {
  Todo: 'Chưa bắt đầu',
  InProgress: 'Đang làm',
  Blocked: 'Gặp khó khăn',
  InReview: 'Chờ rà soát',
  PendingApproval: 'Chờ phê duyệt',
  Done: 'Hoàn thành',
  Cancelled: 'Đã huỷ',
};

export const STATUS_VARIANT: Record<TaskStatus, 'default' | 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'secondary'> = {
  Todo: 'secondary',
  InProgress: 'info',
  Blocked: 'danger',
  InReview: 'warning',
  PendingApproval: 'warning',
  Done: 'success',
  Cancelled: 'neutral',
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  Low: 'Thấp',
  Normal: 'Bình thường',
  High: 'Cao',
  Urgent: 'Khẩn cấp',
};

export const PRIORITY_VARIANT: Record<TaskPriority, 'neutral' | 'default' | 'warning' | 'danger'> = {
  Low: 'neutral',
  Normal: 'default',
  High: 'warning',
  Urgent: 'danger',
};

export const SESSION_LABELS: Record<TaskSession, string> = {
  AllDay: 'Cả ngày',
  Morning: 'Buổi sáng',
  Afternoon: 'Buổi chiều',
};

export const ROLE_LABELS: Record<RelationRole, string> = {
  PrimaryContact: 'Đầu mối chính',
  SecondaryContact: 'Đầu mối phụ',
  Related: 'Liên kết',
};

export const FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  Daily: 'Hằng ngày',
  Weekly: 'Hằng tuần',
  Monthly: 'Hằng tháng',
};

export const WEEKDAY_OPTIONS = [
  { value: 1, label: 'T2' },
  { value: 2, label: 'T3' },
  { value: 3, label: 'T4' },
  { value: 4, label: 'T5' },
  { value: 5, label: 'T6' },
  { value: 6, label: 'T7' },
  { value: 7, label: 'CN' },
];

export const HISTORY_ACTION_LABELS: Record<string, string> = {
  Created: 'Tạo công việc',
  Updated: 'Cập nhật',
  Started: 'Bắt đầu',
  Blocked: 'Báo khó khăn',
  Unblocked: 'Gỡ khó khăn',
  Submitted: 'Nộp kết quả',
  ReviewPassed: 'Rà soát đạt',
  ReviewReturned: 'Trả lại',
  Approved: 'Phê duyệt',
  Rejected: 'Từ chối',
  Cancelled: 'Huỷ',
  Reopened: 'Mở lại',
  StepSkipped: 'Bỏ qua bước',
};

export const TREND_LABELS: Record<string, { label: string; variant: 'success' | 'neutral' | 'danger' | 'secondary' }> = {
  Improving: { label: 'Tiến bộ', variant: 'success' },
  Stable: { label: 'Ổn định', variant: 'secondary' },
  NeedsAttention: { label: 'Cần chú ý', variant: 'danger' },
  NoData: { label: 'Chưa có dữ liệu', variant: 'neutral' },
};

/** Giải thích nhãn xu hướng (tooltip) — theo TrendReason của báo cáo kỳ. */
export const TREND_REASON_LABELS: Record<string, string> = {
  NoActivity: 'Không có việc, nhật ký, quá hạn hay việc vướng trong hai kỳ',
  OverdueUp: 'Số việc quá hạn tồn cuối kỳ tăng so với kỳ trước',
  OnTimeDrop: 'Tỷ lệ đúng hạn giảm từ 10 điểm % trở lên',
  StalledOverdue: 'Còn việc quá hạn nhưng kỳ này chưa hoàn thành việc nào, chưa ghi nhật ký',
  DoneUp: 'Hoàn thành nhiều việc hơn kỳ trước, tỷ lệ đúng hạn không giảm',
  Steady: 'Không có thay đổi đáng kể so với kỳ trước',
};

export const REVIEW_MODE_LABELS: Record<string, string> = {
  None: 'Không yêu cầu',
  DirectManager: 'Quản lý trực tiếp',
  SpecificUser: 'Người cụ thể',
};

export const TARGET_TYPE_LABELS: Record<string, string> = {
  User: 'Theo nhân viên',
  OrgUnit: 'Theo phòng ban',
  Default: 'Mặc định',
};

// ------------------------------------------------------------------ models

export interface TaskRelation {
  id?: string;
  role: RelationRole;
  entityType: string;
  entityTypeName?: string | null;
  entityId?: string | null;
  displayName: string;
  referenceCode?: string | null;
  note?: string | null;
  displayOrder?: number;
}

export interface TaskListItem {
  id: string;
  code: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  session: TaskSession;
  plannedDate: string;
  dueDate?: string | null;
  progressPercent: number;
  estimatedHours?: number | null;
  loggedHours: number;
  source: string;
  recurrenceId?: string | null;
  returnCount: number;
  assigneeUserId: string;
  assigneeName?: string | null;
  assignedByName?: string | null;
  requiresReview: boolean;
  reviewerName?: string | null;
  requiresApproval: boolean;
  approverName?: string | null;
  orgUnitName?: string | null;
  primaryContactName?: string | null;
  primaryContactType?: string | null;
  relationCount: number;
  isOverdue: boolean;
  completedDate?: string | null;
  updatedAtUtc: string;
  rowVersion: string;
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface TaskWorkLog {
  id: string;
  logDate: string;
  hours: number;
  progressPercent: number;
  content: string;
  difficulty?: string | null;
  nextPlan?: string | null;
  createdByName?: string | null;
  createdAtUtc: string;
}

export interface TaskHistory {
  id: string;
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  note?: string | null;
  actorName?: string | null;
  createdAtUtc: string;
}

export interface TaskCapabilities {
  canEdit: boolean;
  canStart: boolean;
  canBlock: boolean;
  canUnblock: boolean;
  canSubmit: boolean;
  canLogWork: boolean;
  canReview: boolean;
  canApprove: boolean;
  canCancel: boolean;
  canReopen: boolean;
  canDelete: boolean;
}

export interface TaskDetail {
  id: string;
  code: string;
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  session: TaskSession;
  plannedDate: string;
  dueDate?: string | null;
  estimatedHours?: number | null;
  progressPercent: number;
  assigneeUserId: string;
  assigneeName?: string | null;
  assignedByName?: string | null;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  legalEntityName?: string | null;
  parentTaskId?: string | null;
  parentTaskCode?: string | null;
  parentTaskTitle?: string | null;
  requiresReview: boolean;
  reviewerUserId?: string | null;
  reviewerName?: string | null;
  requiresApproval: boolean;
  approverUserId?: string | null;
  approverName?: string | null;
  returnCount: number;
  source: string;
  recurrenceId?: string | null;
  recurrenceTitle?: string | null;
  submittedAtUtc?: string | null;
  completedDate?: string | null;
  resultSummary?: string | null;
  blockedReason?: string | null;
  lastReviewNote?: string | null;
  loggedHours: number;
  isOverdue: boolean;
  createdByName?: string | null;
  createdAtUtc: string;
  rowVersion: string;
  relations: TaskRelation[];
  workLogs: TaskWorkLog[];
  histories: TaskHistory[];
  children: { id: string; code: string; title: string; status: TaskStatus; progressPercent: number; dueDate?: string | null; assigneeName?: string | null }[];
  capabilities: TaskCapabilities;
}

export interface SaveTaskRequest {
  title: string;
  description?: string | null;
  priority: TaskPriority;
  session: TaskSession;
  plannedDate: string;
  dueDate?: string | null;
  estimatedHours?: number | null;
  assigneeUserId?: string | null;
  orgUnitId?: string | null;
  parentTaskId?: string | null;
  overrideReviewFlow: boolean;
  requiresReview: boolean;
  reviewerUserId?: string | null;
  requiresApproval: boolean;
  approverUserId?: string | null;
  relations: TaskRelation[];
  rowVersion?: string | null;
}

export interface TaskQuery {
  view?: TaskView;
  status?: string;
  priority?: string;
  assigneeUserId?: string;
  orgUnitId?: string;
  fromDate?: string;
  toDate?: string;
  relationEntityType?: string;
  relationEntityId?: string;
  recurrenceId?: string;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber?: number;
  pageSize?: number;
}

export interface MyDayTask {
  id: string;
  code: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  session: TaskSession;
  plannedDate: string;
  dueDate?: string | null;
  progressPercent: number;
  estimatedHours?: number | null;
  source: string;
  primaryContactName?: string | null;
  primaryContactType?: string | null;
  loggedHoursToday: number;
  isOverdue: boolean;
  bucket: 'Today' | 'Overdue' | 'CarryOver';
  blockedReason?: string | null;
  returnCount: number;
  lastReviewNote?: string | null;
  rowVersion: string;
}

export interface MyDay {
  summary: {
    date: string;
    previousLogDate?: string | null;
    todayCount: number;
    todayDoneCount: number;
    overdueCount: number;
    blockedCount: number;
    pendingMyReviewCount: number;
    pendingMyApprovalCount: number;
    loggedHoursToday: number;
  };
  tasks: MyDayTask[];
  previousLogs: {
    id: string;
    taskId: string;
    taskCode: string;
    taskTitle: string;
    taskStatus: TaskStatus;
    logDate: string;
    hours: number;
    progressPercent: number;
    content: string;
    difficulty?: string | null;
    nextPlan?: string | null;
  }[];
}

export type AttentionKind =
  | 'MyOverdue'
  | 'MyBlocked'
  | 'MyReturned'
  | 'MyDueToday'
  | 'MyStale'
  | 'ReviewWaiting'
  | 'ApprovalWaiting'
  | 'TeamBlocked'
  | 'TeamOverdue';

export interface AttentionItem {
  kind: AttentionKind;
  severity: 1 | 2 | 3;
  days: number;
  detail?: string | null;
  taskId: string;
  code: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  session: TaskSession;
  plannedDate: string;
  dueDate?: string | null;
  progressPercent: number;
  returnCount: number;
  rowVersion: string;
  assigneeUserId: string;
  assigneeName?: string | null;
  primaryContactName?: string | null;
}

export interface Attention {
  counts: { kind: AttentionKind; count: number }[];
  items: AttentionItem[];
}

/** Nhãn & nhóm cho từng loại nhắc việc. */
export const ATTENTION_META: Record<AttentionKind, { group: 'mine' | 'waiting' | 'team'; label: string; describe: (i: AttentionItem) => string }> = {
  MyOverdue: { group: 'mine', label: 'Quá hạn', describe: (i) => `Trễ ${i.days} ngày` },
  MyBlocked: { group: 'mine', label: 'Đang vướng', describe: (i) => i.detail || 'Gặp khó khăn' },
  MyReturned: { group: 'mine', label: 'Bị trả lại', describe: (i) => i.detail || `Trả lại ${i.days} lần` },
  MyDueToday: { group: 'mine', label: 'Hạn hôm nay', describe: () => 'Đến hạn hôm nay' },
  MyStale: { group: 'mine', label: 'Lâu chưa cập nhật', describe: (i) => `${i.days} ngày chưa ghi tiến độ` },
  ReviewWaiting: { group: 'waiting', label: 'Chờ tôi rà soát', describe: (i) => (i.days > 0 ? `Đã chờ ${i.days} ngày` : 'Mới nộp hôm nay') },
  ApprovalWaiting: { group: 'waiting', label: 'Chờ tôi duyệt', describe: (i) => (i.days > 0 ? `Đã chờ ${i.days} ngày` : 'Mới nộp hôm nay') },
  TeamBlocked: { group: 'team', label: 'Nhóm đang vướng', describe: (i) => i.detail || 'Gặp khó khăn' },
  TeamOverdue: { group: 'team', label: 'Nhóm quá hạn', describe: (i) => `Trễ ${i.days} ngày` },
};

export interface WorkloadRow {
  /** Không có từ API — chỉ để thoả ràng buộc kiểu của DataGrid (rowKey dùng userId). */
  id?: string;
  userId: string;
  fullName: string;
  employeeCode?: string | null;
  jobTitle?: string | null;
  orgUnitName?: string | null;
  openCount: number;
  overdueCount: number;
  blockedCount: number;
  inApprovalCount: number;
  plannedInPeriodCount: number;
  doneInPeriodCount: number;
  plannedHours: number;
  loggedHours: number;
  capacityHours: number;
  loadPercent: number;
  loadLevel: 'Low' | 'Balanced' | 'Overloaded';
  fromDate: string;
  toDate: string;
  workingDays: number;
}

/** Lý do của nhãn xu hướng (migration 0184). */
export type PeriodTrendReason = 'NoActivity' | 'OverdueUp' | 'OnTimeDrop' | 'StalledOverdue' | 'DoneUp' | 'Steady';

/**
 * Chỉ số một người, kỳ trước (prev*) và kỳ này (cur*).
 * Phát sinh trong kỳ: planned, planDone, done, dueDone, onTime, newOverdue, rework, hours, logs, difficulties.
 * Tồn tại cuối kỳ: overdue. `blockedNow` chỉ có khi kỳ này chứa hôm nay (null với kỳ đã qua).
 */
export interface PeriodUserSummary {
  /** Không có từ API — chỉ để thoả ràng buộc kiểu của DataGrid (rowKey dùng userId). */
  id?: string;
  userId: string;
  fullName: string;
  employeeCode?: string | null;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  prevPlanned: number;
  prevPlanDone: number;
  prevDone: number;
  prevDueDone: number;
  prevOnTime: number;
  prevOverdue: number;
  prevNewOverdue: number;
  prevRework: number;
  prevHours: number;
  prevLogs: number;
  prevDifficulties: number;
  curPlanned: number;
  curPlanDone: number;
  curDone: number;
  curDueDone: number;
  curOnTime: number;
  curOverdue: number;
  curNewOverdue: number;
  curRework: number;
  curHours: number;
  curLogs: number;
  curDifficulties: number;
  prevCompletionRate?: number | null;
  curCompletionRate?: number | null;
  prevOnTimeRate?: number | null;
  curOnTimeRate?: number | null;
  blockedNow?: number | null;
  trend: string;
  trendReason: PeriodTrendReason;
}

export interface PeriodReport {
  period: {
    periodType: 'Day' | 'Week' | 'Month';
    anchorDate: string;
    currentFrom: string;
    currentTo: string;
    previousFrom: string;
    previousTo: string;
    /** Kỳ Tuần/Tháng đang diễn ra: chỉ số so trên cùng số ngày đã qua của hai kỳ. */
    isInProgress: boolean;
    currentEffectiveTo: string;
    previousEffectiveTo: string;
  };
  users: PeriodUserSummary[];
}

/** Tổng của cả nhóm trong một kỳ của chuỗi xu hướng (migration 0185). periodIndex 0 = kỳ mới nhất. */
export interface PeriodTrendPoint {
  periodIndex: number;
  fromDate: string;
  toDate: string;
  effectiveTo: string;
  planned: number;
  planDone: number;
  done: number;
  dueDone: number;
  onTime: number;
  newOverdue: number;
  overdue: number;
  hours: number;
  completionRate?: number | null;
  onTimeRate?: number | null;
}

/** Chi tiết một người trong hai kỳ — tải khi mở dòng. */
export interface PeriodUserDetail {
  activities: {
    period: 'Previous' | 'Current';
    userId: string;
    logDate: string;
    taskId: string;
    taskCode: string;
    taskTitle: string;
    taskStatus: TaskStatus;
    hours: number;
    progressPercent: number;
    content: string;
    nextPlan?: string | null;
    difficulty?: string | null;
  }[];
  tasks: {
    period: 'Previous' | 'Current';
    userId: string;
    taskId: string;
    taskCode: string;
    taskTitle: string;
    taskStatus: TaskStatus;
    priority: TaskPriority;
    plannedDate: string;
    dueDate?: string | null;
    completedDate?: string | null;
    progressPercent: number;
    isOverdue: boolean;
  }[];
  difficulties: {
    kind: 'Blocked' | 'LogDifficulty';
    userId: string;
    taskId: string;
    taskCode: string;
    taskTitle: string;
    content?: string | null;
    date: string;
  }[];
}

export interface RecurrenceListItem {
  id: string;
  title: string;
  priority: TaskPriority;
  frequency: RecurrenceFrequency;
  sessions: string;
  daysOfWeek?: string | null;
  daysOfMonth?: string | null;
  workingDaysOnly: boolean;
  startDate: string;
  endDate?: string | null;
  generateAheadDays: number;
  lastGeneratedDate?: string | null;
  isActive: boolean;
  estimatedHours?: number | null;
  dueAfterDays?: number | null;
  assigneeUserId: string;
  assigneeName?: string | null;
  orgUnitName?: string | null;
  generatedCount: number;
  openCount: number;
  createdByName?: string | null;
  rowVersion: string;
}

export interface RecurrenceDetail extends Omit<RecurrenceListItem, 'generatedCount' | 'openCount' | 'createdByName'> {
  description?: string | null;
  orgUnitId?: string | null;
  requiresReviewOverride?: boolean | null;
  reviewerUserId?: string | null;
  reviewerName?: string | null;
  requiresApprovalOverride?: boolean | null;
  approverUserId?: string | null;
  approverName?: string | null;
  relations: TaskRelation[];
}

export interface SaveRecurrenceRequest {
  title: string;
  description?: string | null;
  priority: TaskPriority;
  estimatedHours?: number | null;
  dueAfterDays?: number | null;
  assigneeUserId?: string | null;
  orgUnitId?: string | null;
  frequency: RecurrenceFrequency;
  sessions: TaskSession[];
  daysOfWeek?: number[];
  daysOfMonth?: number[];
  workingDaysOnly: boolean;
  startDate: string;
  endDate?: string | null;
  generateAheadDays: number;
  requiresReview?: boolean | null;
  reviewerUserId?: string | null;
  requiresApproval?: boolean | null;
  approverUserId?: string | null;
  relations: TaskRelation[];
  rowVersion?: string | null;
}

export interface ReviewRule {
  id: string;
  name: string;
  targetType: 'User' | 'OrgUnit' | 'Default';
  targetUserId?: string | null;
  targetUserName?: string | null;
  targetOrgUnitId?: string | null;
  targetOrgUnitName?: string | null;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  reviewMode: 'None' | 'DirectManager' | 'SpecificUser';
  reviewerUserId?: string | null;
  reviewerName?: string | null;
  approvalMode: 'None' | 'DirectManager' | 'SpecificUser';
  approverUserId?: string | null;
  approverName?: string | null;
  minPriority?: TaskPriority | null;
  isActive: boolean;
  note?: string | null;
  updatedAtUtc: string;
  rowVersion: string;
}

export type SaveReviewRuleRequest = Omit<ReviewRule, 'id' | 'targetUserName' | 'targetOrgUnitName' | 'legalEntityName' | 'reviewerName' | 'approverName' | 'updatedAtUtc' | 'rowVersion'> & {
  rowVersion?: string | null;
};

export interface RelationEntityType {
  code: string;
  name: string;
  description?: string | null;
  canBeContact: boolean;
  hasLookup: boolean;
  icon?: string | null;
  sortOrder: number;
}

export interface RelationTarget {
  entityId: string;
  code?: string | null;
  name: string;
  subTitle?: string | null;
}

export interface ResolvedReviewFlow {
  requiresReview: boolean;
  reviewerUserId?: string | null;
  reviewerName?: string | null;
  requiresApproval: boolean;
  approverUserId?: string | null;
  approverName?: string | null;
  ruleName?: string | null;
  notes: string[];
}

// ------------------------------------------------------------------ helpers

/** Ngày hôm nay theo giờ máy người dùng (yyyy-MM-dd). */
export const todayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const toIsoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const addDays = (iso: string, days: number): string => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return toIsoDate(new Date(y, m - 1, d + days));
};

const parseIso = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** Thứ 2 của tuần chứa ngày iso. */
export const mondayOf = (iso: string): string => addDays(iso, -((parseIso(iso).getDay() + 6) % 7));
export const sundayOf = (iso: string): string => addDays(mondayOf(iso), 6);
export const endOfMonth = (iso: string): string => {
  const d = parseIso(iso);
  return toIsoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Nhãn ngày thân thiện: "Hôm nay", "Ngày mai", "Hôm qua", "T6 20/11". */
export const friendlyDate = (iso?: string | null): string => {
  if (!iso) return '—';
  const day = iso.slice(0, 10);
  const today = todayIso();
  if (day === today) return 'Hôm nay';
  if (day === addDays(today, 1)) return 'Ngày mai';
  if (day === addDays(today, -1)) return 'Hôm qua';
  const d = parseIso(day);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${WEEKDAY_SHORT[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}${sameYear ? '' : `/${d.getFullYear()}`}`;
};

/** Số ngày từ hôm nay tới hạn (âm = đã quá hạn). */
export const daysUntil = (iso?: string | null, base: string = todayIso()): number | null => {
  if (!iso) return null;
  return Math.round((parseIso(iso).getTime() - parseIso(base).getTime()) / 86_400_000);
};

/** Nhãn ngày đứng giữa câu: "hôm nay", "ngày mai", "T7 21/11" (giữ hoa cho thứ). */
export const inlineDate = (iso?: string | null): string => {
  const f = friendlyDate(iso);
  return /^(Hôm|Ngày)/.test(f) ? f.toLowerCase() : f;
};

/** Mốc chọn nhanh cho ngày làm / hạn. */
export const datePresets = (base = todayIso()) => [
  { label: 'Hôm nay', value: base },
  { label: 'Ngày mai', value: addDays(base, 1) },
  { label: 'Cuối tuần', value: addDays(mondayOf(base), 4) < base ? sundayOf(base) : addDays(mondayOf(base), 4) },
  { label: 'Tuần sau', value: addDays(mondayOf(base), 7) },
  { label: 'Cuối tháng', value: endOfMonth(base) },
];

/** Gợi ý "bước tiếp theo" theo trạng thái — giúp người dùng biết phải làm gì. */
export const nextStepHint = (status: TaskStatus, requiresReview: boolean, requiresApproval: boolean): string | null => {
  switch (status) {
    case 'Todo':
      return 'Bấm "Bắt đầu" khi bắt tay vào làm, hoặc ghi nhật ký — công việc sẽ tự chuyển sang Đang làm.';
    case 'InProgress':
      return requiresReview
        ? 'Cập nhật tiến độ hằng ngày. Khi xong, "Nộp kết quả" để người rà soát kiểm tra.'
        : requiresApproval
          ? 'Cập nhật tiến độ hằng ngày. Khi xong, "Nộp kết quả" để người phê duyệt xác nhận.'
          : 'Cập nhật tiến độ hằng ngày. Khi xong, "Nộp kết quả" là hoàn thành.';
    case 'Blocked':
      return 'Đang vướng — khi đã xử lý xong, bấm "Gỡ khó khăn" để tiếp tục.';
    case 'InReview':
      return 'Đang chờ người rà soát kiểm tra kết quả.';
    case 'PendingApproval':
      return 'Đang chờ người phê duyệt xác nhận kết quả.';
    default:
      return null;
  }
};

/** Mô tả lịch lặp bằng chữ: "Thứ 2, 4, 6 — buổi sáng". */
export const describeSchedule = (r: Pick<RecurrenceListItem, 'frequency' | 'sessions' | 'daysOfWeek' | 'daysOfMonth' | 'workingDaysOnly'>): string => {
  const sessions = r.sessions
    .split(',')
    .filter(Boolean)
    .map((s) => SESSION_LABELS[s as TaskSession]?.toLowerCase() ?? s)
    .join(' + ');
  if (r.frequency === 'Daily') return `Hằng ngày${r.workingDaysOnly ? ' (T2–T6)' : ''} — ${sessions}`;
  if (r.frequency === 'Weekly') {
    const days = (r.daysOfWeek ?? '')
      .split(',')
      .filter(Boolean)
      .map((d) => WEEKDAY_OPTIONS.find((w) => w.value === Number(d))?.label ?? d)
      .join(', ');
    return `Hằng tuần: ${days} — ${sessions}`;
  }
  const days = (r.daysOfMonth ?? '')
    .split(',')
    .filter(Boolean)
    .map((d) => (d === '-1' ? 'cuối tháng' : `ngày ${d}`))
    .join(', ');
  return `Hằng tháng: ${days} — ${sessions}`;
};

/** "Hạn ngày mai" / "Hạn hôm nay" / "Hạn T6 20/11" — viết thường từ tương đối khi đứng sau chữ "Hạn". */
export const dueText = (iso?: string | null): string => {
  const f = friendlyDate(iso);
  return /^(Hôm|Ngày)/.test(f) ? f.toLowerCase() : f;
};
