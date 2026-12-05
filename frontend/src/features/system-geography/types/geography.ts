/**
 * SYS-REF-03 — Địa lý phân cấp và lịch sử địa giới
 * Kiểu dữ liệu phía Frontend, bám sát API contract (backend đã implement & deploy):
 *   Base prefix: /api/v1/system/geography
 *
 * Shape phân trang: backend dùng chung `PagedResult<T>` => serialize camelCase:
 *   { items, page, pageSize, totalItems, totalPages }
 * Query string phân trang dùng `page` + `pageSize` (bind vào `Page`/`PageSize` của filter DTO).
 *
 * Lưu ý về RowVersion:
 * - Response: `rowVersion` là byte[] -> System.Text.Json (Web defaults) serialize thành
 *   chuỗi Base64. Đây là nguồn duy nhất FE dùng để gửi lại phiên bản.
 *   (`rowVersionBase64` cũng xuất hiện trong response vì là thuộc tính get-only của DTO
 *   backend, nhưng FE KHÔNG dùng — payload chỉ gửi key `rowVersion`.)
 * - Request (Update/Activate/Deactivate/Merge): backend `Update*Request` chỉ khai báo một
 *   thuộc tính `RowVersion` kiểu string. Binding là case-insensitive nên key JSON đúng
 *   là `rowVersion`; gửi `rowVersionBase64` sẽ bị bỏ qua và dẫn tới CONCURRENCY_CONFLICT giả.
 *   Payload luôn gửi key `rowVersion` với giá trị Base64.
 * - Nguồn rowVersion khi sửa:
 *   đơn vị   -> GET /units/{id}      (sp_System_Geography_Unit_GetById select u.[RowVersion])
 *   quốc gia -> GET /countries/{id}  (sp_System_Geography_Country_GetById select u.[RowVersion])
 *   loại vị  -> dòng danh sách (SP đã select t.[RowVersion])
 *   nguồn DL -> dòng danh sách (SP đã select s.[RowVersion])
 *
 * Lưu ý về phân trang:
 * - Query string dùng `page` + `pageSize` (backend bind vào `Page`/`PageSize` của filter DTO).
 *   Không có `pageNumber` nào được backend bind.
 * - Response `PagedResult<T>` -> { items, page, pageSize, totalItems, totalPages }.
 *
 * Lưu ý về các cột không có trong SP phân trang:
 * - `sp_System_Geography_Unit_GetPagedList` KHÔNG select CountryCode / ParentCode /
 *   SourceId / SourceVersion / ChangeType => các trường này về null ở endpoint danh sách,
 *   chỉ có giá trị ở GET /units/{id}. FE phải nạp chi tiết khi sửa để không mất dữ liệu.
 * - `sp_System_Geography_Country_GetPagedList` CÓ select SourceId / SourceVersion / ChangeType
 *   và u.[RowVersion], nhưng FE vẫn nạp GET /countries/{id} để lấy rowVersion mới nhất.
 *
 * Lưu ý về Import:
 * - GET /imports (danh sách) -> PagedResult<GeographyImportBatchDto> (KHÔNG kèm dòng).
 * - GET /imports/{batchId}    -> GeographyImportDetailDto = các trường của batch KÈM mảng `rows`.
 * - POST /imports/preview     -> GeographyImportPreviewResult (đã kèm `rows` từ validate trong bộ nhớ).
 */

/** Kết quả phân trang chuẩn hoá cho toàn bộ endpoint GET của Geography. */
export interface GeographyPagedResult<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
  pageSize: number;
  /** Backend `PagedResult.Page` (serialize camelCase => "page"). Luôn có mặt trong response. */
  page: number;
}

/**
 * Đơn vị địa lý — node của cây địa lý (cấp quốc gia cũng là một `GeographyUnit`).
 * Bám sát `GeographyUnitDto` của backend.
 */
export interface GeographyUnit {
  id: string;
  code: string;
  name: string;
  unitTypeId: string;
  unitTypeCode?: string | null;
  unitTypeName?: string | null;
  countryId?: string | null;
  countryCode?: string | null;
  parentUnitId?: string | null;
  parentCode?: string | null;
  isActive: boolean;
  mergedIntoUnitId?: string | null;
  versionNo?: number | null;
  effectiveFromUtc?: string | null;
  effectiveToUtc?: string | null;
  sourceId?: string | null;
  sourceVersion?: string | null;
  changeType?: string | null;
  /**
   * `rowVersion` là `byte[]` -> System.Text.Json serialize thành chuỗi Base64.
   * Đây là nguồn duy nhất FE dùng để gửi lại (key JSON đúng là `rowVersion`).
   * `rowVersionBase64` là thuộc tính get-only của DTO backend (cùng giá trị Base64)
   * — được serialize kèm nhưng FE không dùng.
   */
  rowVersion?: string | null;
  rowVersionBase64?: string | null;
  /** Thuộc tính get-only của DTO backend: `ACTIVE` / `INACTIVE`. */
  statusLabel?: string | null;
  createdAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

/** Quốc gia — cấp gốc của cây địa lý, cùng DTO với đơn vị địa lý. */
export type GeographyCountry = GeographyUnit;

/** Loại đơn vị hành chính (taxonomy cấp, không hardcode 3 cấp). */
export interface GeographyUnitType {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  parentTypeId?: string | null;
  parentTypeCode?: string | null;
  sortOrder?: number | null;
  isActive: boolean;
  isCountryLevel?: boolean;
  /**
   * `rowVersion` là `byte[]` -> System.Text.Json serialize thành chuỗi Base64.
   * Gửi lại key `rowVersion` (không dùng `rowVersionBase64`).
   */
  rowVersion?: string | null;
  rowVersionBase64?: string | null;
  /** Thuộc tính get-only của DTO backend: `ACTIVE` / `INACTIVE`. */
  statusLabel?: string | null;
  createdAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

/** Nguồn dữ liệu địa giới (PO-005) — mã + phiên bản + URL tham chiếu. */
export interface GeographySource {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  sourceUrl?: string | null;
  isActive: boolean;
  /**
   * `rowVersion` là `byte[]` -> System.Text.Json serialize thành chuỗi Base64.
   * Gửi lại key `rowVersion` (không dùng `rowVersionBase64`).
   */
  rowVersion?: string | null;
  rowVersionBase64?: string | null;
  /** Thuộc tính get-only của DTO backend: `ACTIVE` / `INACTIVE`. */
  statusLabel?: string | null;
  createdAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

/** Node của cây địa lý (dạng phẳng, `level` để dựng cây phía client). */
export interface GeographyUnitTreeNode {
  id: string;
  code: string;
  name: string;
  unitTypeId: string;
  unitTypeCode?: string | null;
  unitTypeName?: string | null;
  countryId?: string | null;
  parentUnitId?: string | null;
  isActive: boolean;
  mergedIntoUnitId?: string | null;
  versionNo?: number | null;
  level: number;
  /**
   * `rowVersion` là `byte[]` -> System.Text.Json serialize thành chuỗi Base64.
   * Gửi lại key `rowVersion` (không dùng `rowVersionBase64`).
   */
  rowVersion?: string | null;
  rowVersionBase64?: string | null;
}

/** Một phiên bản hiệu lực của đơn vị (lịch sử tên / mốc hiệu lực). */
export interface GeographyUnitVersion {
  id: string;
  unitId: string;
  versionNo: number;
  name: string;
  effectiveFromUtc?: string | null;
  effectiveToUtc?: string | null;
  sourceId?: string | null;
  sourceVersion?: string | null;
  changeType?: string | null;
  /**
   * `rowVersion` là `byte[]` -> System.Text.Json serialize thành chuỗi Base64.
   * Gửi lại key `rowVersion` (không dùng `rowVersionBase64`).
   */
  rowVersion?: string | null;
  rowVersionBase64?: string | null;
  createdAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

/** Kết quả resolve tên đơn vị tại một thời điểm (giữ ngữ cảnh lịch sử). */
export interface GeographyUnitResolveResult {
  unitId: string;
  code: string;
  name?: string | null;
  countryId?: string | null;
  parentUnitId?: string | null;
  versionNo?: number | null;
  effectiveFromUtc?: string | null;
  effectiveToUtc?: string | null;
  changeType?: string | null;
  sourceId?: string | null;
  sourceVersion?: string | null;
  isValidAtAsOf?: boolean;
}

/** Hành động của một dòng trong batch import. */
export type GeographyImportAction = 'CREATE' | 'UPDATE' | 'UNCHANGED' | 'ERROR';

/** Một dòng kết quả preview import (kèm lỗi theo dòng). */
export interface GeographyImportRow {
  id?: string | null;
  rowNumber: number;
  code?: string | null;
  name?: string | null;
  parentCode?: string | null;
  unitTypeCode?: string | null;
  countryCode?: string | null;
  action: GeographyImportAction;
  errorMessage?: string | null;
}

/** Batch import staging (danh sách phân trang — KHÔNG kèm dòng). */
export interface GeographyImportBatch {
  id: string;
  fileName?: string | null;
  contentHash?: string | null;
  sourceId?: string | null;
  status?: string | null;
  totalRows?: number | null;
  createCount?: number | null;
  updateCount?: number | null;
  unchangedCount?: number | null;
  errorCount?: number | null;
  committedAtUtc?: string | null;
  createdByUserId?: string | null;
  /** `byte[]` serialize thành chuỗi Base64 (System.Text.Json). */
  rowVersion?: string | null;
  rowVersionBase64?: string | null;
  createdAtUtc?: string | null;
  updatedAtUtc?: string | null;
}

/**
 * Chi tiết batch import (`GET /imports/{batchId}`) — `GeographyImportDetailDto`:
 * toàn bộ trường của batch KÈM mảng `rows` (mỗi dòng kèm hành động và lỗi theo dòng).
 */
export interface GeographyImportDetail extends GeographyImportBatch {
  rows: GeographyImportRow[];
}

/** Kết quả preview import (upload -> validate theo dòng, chưa ghi dữ liệu nghiệp vụ). */
export interface GeographyImportPreviewResult {
  batchId: string;
  fileName?: string | null;
  contentHash?: string | null;
  totalRows: number;
  createCount: number;
  updateCount: number;
  unchangedCount: number;
  errorCount: number;
  hasErrors: boolean;
  rows: GeographyImportRow[];
}

/**
 * Kết quả commit batch import.
 * Lưu ý: backend khai báo `UpdateCount` => camelCase là `updateCount`
 * (không phải `updatedCount`).
 */
export interface GeographyImportCommitResult {
  batchId: string;
  status?: string | null;
  createdCount: number;
  updateCount: number;
  unchangedCount: number;
  errorCount: number;
  alreadyCommitted: boolean;
}

// ---------------------------------------------------------------------------
// Filter
// ---------------------------------------------------------------------------

export interface GeographyPageFilter {
  page?: number;
  pageSize?: number;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

export interface GeographyUnitFilter extends GeographyPageFilter {
  countryId?: string;
  parentUnitId?: string;
  unitTypeCode?: string;
  asOfDate?: string;
  isActive?: boolean | '';
}

export interface GeographyUnitTypeFilter extends GeographyPageFilter {
  parentTypeId?: string;
  isActive?: boolean | '';
}

export interface GeographySourceFilter extends GeographyPageFilter {
  isActive?: boolean | '';
}

export interface GeographyImportFilter extends GeographyPageFilter {
  status?: string;
}

// ---------------------------------------------------------------------------
// Payload (bám sát request DTO của backend)
// ---------------------------------------------------------------------------

export interface CreateGeographyUnitPayload {
  code: string;
  name: string;
  unitTypeId: string;
  countryId?: string | null;
  parentUnitId?: string | null;
  sourceId?: string | null;
  sourceVersion?: string | null;
  effectiveFromUtc?: string | null;
}

/** Backend `UpdateGeographyUnitRequest` không cho sửa UnitType/Country/IsActive. */
export interface UpdateGeographyUnitPayload {
  name: string;
  parentUnitId?: string | null;
  sourceId?: string | null;
  sourceVersion?: string | null;
  effectiveFromUtc?: string | null;
  rowVersion: string;
}

/** Quốc gia dùng chung create unit nhưng controller tự ép CountryId/ParentUnitId = null. */
export interface CreateGeographyCountryPayload {
  code: string;
  name: string;
  unitTypeId: string;
  sourceId?: string | null;
  sourceVersion?: string | null;
  effectiveFromUtc?: string | null;
}

export interface UpdateGeographyCountryPayload {
  name: string;
  sourceId?: string | null;
  sourceVersion?: string | null;
  effectiveFromUtc?: string | null;
  rowVersion: string;
}

export interface CreateGeographyUnitTypePayload {
  code: string;
  name: string;
  description?: string | null;
  parentTypeId?: string | null;
  /** Backend `int SortOrder` (không nullable) — mặc định 0. */
  sortOrder?: number;
}

export interface UpdateGeographyUnitTypePayload {
  name: string;
  description?: string | null;
  parentTypeId?: string | null;
  /** Backend `int SortOrder` (không nullable) — mặc định 0. */
  sortOrder?: number;
  rowVersion: string;
}

export interface CreateGeographySourcePayload {
  code: string;
  name: string;
  description?: string | null;
  sourceUrl?: string | null;
}

export interface UpdateGeographySourcePayload {
  name: string;
  description?: string | null;
  sourceUrl?: string | null;
  rowVersion: string;
}

/** Payload đổi trạng thái (activate/deactivate) — bắt buộc RowVersion. */
export interface ChangeGeographyStatusPayload {
  rowVersion: string;
}

/** Payload sáp nhập đơn vị (không xoá bản ghi gốc, chỉ đóng version + tạo version mới). */
export interface MergeGeographyUnitPayload {
  mergedIntoUnitId: string;
  sourceId?: string | null;
  sourceVersion?: string | null;
  effectiveFromUtc?: string | null;
  rowVersion: string;
}

// ---------------------------------------------------------------------------
// Permission codes (Rule 40 — Direct GBAC)
// ---------------------------------------------------------------------------

export const GEOGRAPHY_PERMISSIONS = {
  view: 'system.geography.view',
  manage: 'system.geography.manage',
  import: 'system.geography.import',
} as const;

/** Mã lỗi backend cần xử lý riêng (Rule 25 — trạng thái 409). */
export const GEOGRAPHY_ERROR_CODES = {
  duplicateCode: 'DUPLICATE_CODE',
  concurrencyConflict: 'CONCURRENCY_CONFLICT',
  cyclicHierarchy: 'CYCLIC_HIERARCHY',
  cannotParentSelf: 'CANNOT_PARENT_SELF',
  invalidParentUnit: 'INVALID_PARENT_UNIT',
  unitAlreadyMerged: 'UNIT_ALREADY_MERGED',
} as const;
