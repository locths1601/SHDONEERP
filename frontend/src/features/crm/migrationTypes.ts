import type { StatusTone } from '@/components/common/StatusBadge';

/**
 * FEAT-12 A2 / CR-FND03-02 — chuyển cơ hội đang mở từ phiên bản pipeline cũ sang phiên bản đang chạy.
 * API: GET/POST /api/v1/crm/pipelines/{pipelineId}/migrations.
 */

export type CrmMigrationMappingSource = 'Auto' | 'Manual' | 'Missing';

export interface CrmMigrationSourceDto {
  versionId: string;
  versionNo: number;
  status: 'Published' | 'Superseded' | string;
  openOpportunityCount: number;
}

export interface CrmMigrationSourcesDto {
  pipelineId: string;
  currentVersionId?: string | null;
  currentVersionNo?: number | null;
  canMigrate: boolean;
  /** Không gồm phiên bản đang chạy. */
  sources: CrmMigrationSourceDto[];
}

export interface CrmPipelineMigrationRequest {
  fromVersionId: string;
  /** Mặc định = phiên bản đang chạy. */
  toVersionId?: string | null;
  /** fromStageCode → toStageCode; thiếu thì server khớp theo mã. */
  stageMap: Record<string, string>;
  dryRun: boolean;
  comment?: string | null;
}

export interface CrmMigrationStageRowDto {
  fromStageCode: string;
  fromStageName?: string | null;
  toStageCode?: string | null;
  toStageName?: string | null;
  mappingSource: CrmMigrationMappingSource | string;
  opportunityCount: number;
  /** Số cơ hội sẽ không đạt điều kiện Entry của stage đích (chỉ cảnh báo). */
  gateWarningCount: number;
}

export interface CrmMigrationTargetStageDto {
  stageCode: string;
  name: string;
  category: string;
}

export interface CrmPipelineMigrationResultDto {
  dryRun: boolean;
  fromVersionId: string;
  fromVersionNo: number;
  toVersionId: string;
  toVersionNo: number;
  totalOpen: number;
  migrated: number;
  failed: number;
  stages: CrmMigrationStageRowDto[];
  targetStages: CrmMigrationTargetStageDto[];
  missingMappings: string[];
  errors: string[];
}

// ------------------------------------------------------------------ hàm thuần (dùng chung drawer + test)

export const MAPPING_SOURCE_META: Record<string, { label: string; tone: StatusTone }> = {
  Auto: { label: 'Tự động', tone: 'info' },
  Manual: { label: 'Thủ công', tone: 'purple' },
  Missing: { label: 'Chưa ánh xạ', tone: 'danger' },
};
export const getMappingSourceMeta = (s?: string | null) => MAPPING_SOURCE_META[s ?? ''] ?? { label: s || '—', tone: 'neutral' as StatusTone };

/** Phiên bản nguồn còn cơ hội đang mở — mới nhất trước. */
export const migrationCandidates = (dto: CrmMigrationSourcesDto | null | undefined): CrmMigrationSourceDto[] =>
  [...(dto?.sources ?? [])].filter((s) => s.openOpportunityCount > 0 && s.versionId !== dto?.currentVersionId).sort((a, b) => b.versionNo - a.versionNo);

/** Hiện nút "Chuyển dữ liệu sang v{n}" khi có quyền, có phiên bản đang chạy và còn cơ hội ở phiên bản cũ. */
export const shouldOfferMigration = (dto: CrmMigrationSourcesDto | null | undefined): boolean =>
  Boolean(dto?.canMigrate && dto.currentVersionId && migrationCandidates(dto).length > 0);

export const totalOpenInOldVersions = (dto: CrmMigrationSourcesDto | null | undefined) => migrationCandidates(dto).reduce((s, x) => s + x.openOpportunityCount, 0);

/** Ánh xạ người dùng chọn (ghi đè) — chỉ gửi các dòng đã đổi, còn lại để server khớp theo mã. */
export type StageOverrides = Record<string, string>;

/** Đặt / gỡ ghi đè: chọn đúng stage đã tự khớp (Auto) → gỡ ghi đè để server giữ "Tự động". */
export const setStageOverride = (overrides: StageOverrides, row: Pick<CrmMigrationStageRowDto, 'fromStageCode' | 'toStageCode' | 'mappingSource'>, toStageCode: string | null): StageOverrides => {
  const next = { ...overrides };
  if (!toStageCode || (row.mappingSource === 'Auto' && row.toStageCode === toStageCode)) delete next[row.fromStageCode];
  else next[row.fromStageCode] = toStageCode;
  return next;
};

/** Stage đích đang hiển thị cho một dòng (ghi đè chưa chạy thử → ưu tiên ghi đè). */
export const effectiveTarget = (row: Pick<CrmMigrationStageRowDto, 'fromStageCode' | 'toStageCode'>, overrides: StageOverrides): string | null =>
  overrides[row.fromStageCode] ?? row.toStageCode ?? null;

/** Dòng còn cơ hội nhưng chưa có stage đích (tính cả ghi đè chưa chạy thử). */
export const unmappedRows = (rows: CrmMigrationStageRowDto[], overrides: StageOverrides) =>
  rows.filter((r) => r.opportunityCount > 0 && !effectiveTarget(r, overrides));

export const buildMigrationRequest = (fromVersionId: string, overrides: StageOverrides, dryRun: boolean, comment?: string | null): CrmPipelineMigrationRequest => ({
  fromVersionId,
  stageMap: Object.fromEntries(Object.entries(overrides).filter(([k, v]) => k && v)),
  dryRun,
  comment: comment?.trim() || null,
});

/** Khoá so sánh để biết bảng ánh xạ đã đổi so với lần chạy thử gần nhất. */
export const overridesKey = (fromVersionId: string | null, overrides: StageOverrides) =>
  `${fromVersionId ?? ''}|${Object.keys(overrides)
    .sort()
    .map((k) => `${k}=${overrides[k]}`)
    .join(',')}`;

/** Có thể chạy thật: đã chạy thử với đúng bảng ánh xạ hiện tại, không còn dòng thiếu và còn cơ hội để chuyển. */
export const canExecuteMigration = (result: CrmPipelineMigrationResultDto | null | undefined, stale: boolean) =>
  Boolean(result && result.dryRun && !stale && result.missingMappings.length === 0 && result.totalOpen > 0);

export const migrationErrorMessage = (err: unknown, fallback = 'Không chuyển được dữ liệu.'): string => {
  const e = (err && typeof err === 'object' ? err : {}) as { status?: number; code?: string; message?: string };
  if (e.code === 'CRM_MIGRATION_MAP_INCOMPLETE') return e.message || 'Còn giai đoạn chưa ánh xạ — chọn giai đoạn đích rồi chạy thử lại.';
  if (e.code === 'FORBIDDEN' || e.status === 403) return e.message || 'Chuyển dữ liệu cần quyền crm.pipeline.configure ở khối của pipeline.';
  if (e.code === 'NOT_FOUND' || e.status === 404) return e.message || 'Không tìm thấy pipeline hoặc phiên bản.';
  return e.message || fallback;
};
