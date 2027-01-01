import type { PagedResult } from '../newsfeed/types';

export type { PagedResult };

/** Hành chính — văn phòng phẩm (EO-13, EO-14). Khớp DTO ở backend `Modules/EOffice/Stationery/StationeryDtos.cs`. */
export type StationeryPurpose = 'Request' | 'Approve' | 'Manage' | 'Any';
export type StationeryRequestStatus = 'Submitted' | 'Issued' | 'Rejected' | 'Cancelled';
export type StationeryMovementKind = 'Receipt' | 'Adjustment' | 'Issue';
export type StationeryRequestView = 'Mine' | 'All';

export interface StationeryLegalEntityOption {
  id: string;
  name: string;
  isHome: boolean;
  canRequest: boolean;
  canApprove: boolean;
  canManage: boolean;
}

export interface StationeryItem {
  id: string;
  legalEntityId: string;
  code: string;
  name: string;
  groupName: string | null;
  unit: string;
  unitPrice: number;
  minStock: number;
  onHand: number;
  isActive: boolean;
  isLowStock: boolean;
  pendingQuantity: number;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
}

export interface StationeryItemQuery {
  legalEntityId?: string;
  searchTerm?: string;
  groupName?: string;
  status?: 'Active' | 'Inactive' | 'All';
  lowStockOnly?: boolean;
  pageNumber: number;
  pageSize: number;
}

export interface StationeryMovement {
  id: string;
  kind: StationeryMovementKind;
  quantity: number;
  balanceAfter: number;
  unitPrice: number | null;
  occurredOn: string;
  note: string | null;
  requestId: string | null;
  requesterName: string | null;
  createdByName: string | null;
  createdAtUtc: string;
}

export interface SaveStationeryItemRequest {
  legalEntityId: string;
  code?: string | null;
  name: string;
  groupName: string | null;
  unit: string;
  unitPrice: number;
  minStock: number;
  isActive: boolean;
  rowVersionBase64: string | null;
}

export interface StationeryReceiptRequest {
  quantity: number;
  unitPrice: number | null;
  occurredOn: string | null;
  note: string | null;
  rowVersionBase64: string | null;
}

export interface StationeryAdjustmentRequest {
  countedQuantity: number;
  occurredOn: string | null;
  reason: string;
  rowVersionBase64: string | null;
}

export interface StationeryStockResult {
  onHand: number;
  delta: number;
}

export interface StationeryRequestQuery {
  view: StationeryRequestView;
  legalEntityId?: string;
  status?: StationeryRequestStatus;
  searchTerm?: string;
  pageNumber: number;
  pageSize: number;
}

export interface StationeryRequestListItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  requesterUserId: string;
  requesterName: string;
  requesterEmployeeCode: string | null;
  requesterOrgUnitName: string | null;
  status: StationeryRequestStatus;
  note: string | null;
  createdAtUtc: string;
  decidedAtUtc: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  lineCount: number;
  firstItemName: string | null;
  hasShortage: boolean;
  rowVersionBase64: string | null;
}

export interface StationeryRequestLine {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  onHand: number;
  itemIsActive: boolean;
  requestedQuantity: number;
  issuedQuantity: number | null;
  note: string | null;
  sortOrder: number;
}

export interface StationeryRequestDetail extends Omit<StationeryRequestListItem, 'lineCount' | 'firstItemName' | 'hasShortage'> {
  decidedByUserId: string | null;
  canApprove: boolean;
  canCancel: boolean;
  lines: StationeryRequestLine[];
}

export interface CreateStationeryRequestRequest {
  legalEntityId: string;
  note: string | null;
  lines: { itemId: string; quantity: number; note: string | null }[];
}

export interface CreateStationeryRequestResult {
  id: string;
  shortageWarnings: string[];
}

export interface IssueStationeryRequestRequest {
  lines: { lineId: string; issuedQuantity: number }[];
  note: string | null;
  rowVersionBase64: string | null;
}

// ---------------------------------------------------------------- HC-V01 nhập danh mục từ Excel
export interface StationeryImportRow {
  rowNumber: number;
  code: string;
  name: string;
  unit: string;
  groupName: string | null;
  unitPrice: number | null;
  minStock: number | null;
  action: 'Create' | 'Update' | null;
  errors: string[];
  isValid: boolean;
}

export interface StationeryImportPreview {
  fileName: string;
  legalEntityId: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  toCreate: number;
  toUpdate: number;
  canCommit: boolean;
  rows: StationeryImportRow[];
}

export interface StationeryImportCommitResult {
  created: number;
  updated: number;
}

// ---------------------------------------------------------------- HC-V06 báo cáo cấp phát
export interface StationeryIssueReportRow {
  /** yyyy-MM */
  month: string;
  orgUnitName: string | null;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  groupName: string | null;
  quantity: number;
  /** Số lượng × đơn giá lúc cấp (phiếu cũ chưa có giá: đơn giá hiện tại). */
  amount: number;
  requestCount: number;
}

export interface StationeryIssueReportQuery {
  legalEntityId: string;
  fromMonth: string;
  toMonth: string;
}
