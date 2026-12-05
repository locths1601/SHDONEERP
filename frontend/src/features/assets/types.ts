export type AssetTrackingMode = 'Serialized' | 'QuantityPooled' | 'SeatLicense';
export type AssetAccountingClass = 'FixedAsset' | 'ToolEquipment' | 'IntangibleLicense' | 'ConsumableReusable';
export type AssetStatus =
  | 'Draft'
  | 'InStock'
  | 'Reserved'
  | 'Allocated'
  | 'OnLoan'
  | 'InMaintenance'
  | 'PendingDisposal'
  | 'Disposed'
  | 'Lost'
  | 'WrittenOff';
export type AssetCondition = 'New' | 'Good' | 'Fair' | 'Damaged' | 'Unusable';
export type AssetCustodianType = 'Employee' | 'OrgUnit' | 'LocationRoom' | 'Warehouse';
export type AssetAllocationType = 'Assigned' | 'TemporaryLoan';
export type AssetConfirmationStatus = 'NotRequired' | 'Pending' | 'Confirmed' | 'Disputed' | 'Cancelled';
export type AssetClearanceStatus =
  | 'PendingReturn'
  | 'ReturnedGood'
  | 'ReturnedDamaged'
  | 'Compensated'
  | 'Waived'
  | 'Cancelled';
export type AssetRequestType = 'NewAllocation' | 'TemporaryLoan' | 'Replacement';
export type AssetRequestStatus =
  | 'Draft'
  | 'Submitted'
  | 'Approved'
  | 'PartiallyFulfilled'
  | 'Fulfilled'
  | 'Rejected'
  | 'Cancelled';

export interface AssetCategory {
  id: string;
  parentCategoryId?: string | null;
  parentCategoryName?: string | null;
  code: string;
  name: string;
  accountingClass: AssetAccountingClass;
  trackingMode: AssetTrackingMode;
  codePrefix: string;
  defaultUsefulLifeMonths?: number | null;
  requireHandoverConfirmation: boolean;
  isActive: boolean;
  rowVersionBase64: string;
}

export interface AssetListQuery {
  searchTerm?: string;
  legalEntityId?: string;
  branchId?: string;
  categoryId?: string;
  status?: string;
  trackingMode?: string;
  overdueOnly?: boolean;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

export interface AssetListItem {
  id: string;
  ownerLegalEntityId: string;
  ownerLegalEntityName: string;
  ownerLegalEntityCode?: string | null;
  managingBranchId?: string | null;
  managingBranchName?: string | null;
  categoryId: string;
  categoryName: string;
  categoryCodePrefix: string;
  assetCode: string;
  barcodeValue: string;
  name: string;
  modelName?: string | null;
  manufacturer?: string | null;
  serialNumber?: string | null;
  trackingMode: AssetTrackingMode;
  status: AssetStatus;
  condition: AssetCondition;
  totalQty: number;
  availableQty: number;
  allocatedQty: number;
  maintenanceQty: number;
  currentCustodianType?: string | null;
  currentCustodianEmployeeId?: string | null;
  currentCustodianEmployeeCode?: string | null;
  currentCustodianEmployeeName?: string | null;
  currentOrgUnitId?: string | null;
  currentOrgUnitName?: string | null;
  currentLocationText?: string | null;
  custodyConfirmed: boolean;
  allocatedAtUtc?: string | null;
  dueReturnDate?: string | null;
  purchaseDate?: string | null;
  originalCost?: number | null;
  netBookValue?: number | null;
  warrantyEndDate?: string | null;
  createdAtUtc: string;
  rowVersionBase64: string;
}

export interface AssetAllocationItem {
  id: string;
  assetId: string;
  custodianType: AssetCustodianType;
  custodianEmployeeId?: string | null;
  custodianEmployeeCode?: string | null;
  custodianEmployeeName?: string | null;
  custodianOrgUnitId?: string | null;
  custodianOrgUnitName?: string | null;
  locationName?: string | null;
  allocationType: AssetAllocationType;
  quantity: number;
  allocatedAtUtc: string;
  expectedReturnDate?: string | null;
  status: string;
  confirmationStatus: AssetConfirmationStatus;
  confirmedAtUtc?: string | null;
  disputeReason?: string | null;
  rowVersionBase64: string;
}

export interface AssetTransactionItem {
  id: string;
  transactionNo: string;
  transactionType: string;
  quantity: number;
  fromCustodianType?: string | null;
  fromEmployeeCode?: string | null;
  fromEmployeeName?: string | null;
  fromOrgUnitName?: string | null;
  toCustodianType?: string | null;
  toEmployeeCode?: string | null;
  toEmployeeName?: string | null;
  toOrgUnitName?: string | null;
  conditionBefore?: string | null;
  conditionAfter?: string | null;
  confirmationStatus: AssetConfirmationStatus;
  confirmedAtUtc?: string | null;
  confirmationNote?: string | null;
  compensationAmount?: number | null;
  note?: string | null;
  performedByName?: string | null;
  performedAtUtc: string;
}

export interface AssetDetail extends AssetListItem {
  accountingClass: AssetAccountingClass;
  requireHandoverConfirmation: boolean;
  parentAssetId?: string | null;
  parentAssetCode?: string | null;
  parentAssetName?: string | null;
  inServiceDate?: string | null;
  invoiceNumber?: string | null;
  usefulLifeMonths?: number | null;
  notes?: string | null;
  updatedAtUtc?: string | null;
  activeAllocations: AssetAllocationItem[];
  transactions: AssetTransactionItem[];
}

export interface AssetDashboardSummary {
  totalAssets: number;
  inStockCount: number;
  allocatedCount: number;
  onLoanCount: number;
  overdueLoanCount: number;
  inMaintenanceCount: number;
  pendingConfirmationCount: number;
  pendingClearanceCount: number;
  totalOriginalCost?: number | null;
  totalNetBookValue?: number | null;
}

export interface MyAssetAllocation {
  allocationId: string;
  assetId: string;
  assetCode: string;
  barcodeValue: string;
  assetName: string;
  modelName?: string | null;
  serialNumber?: string | null;
  categoryName: string;
  condition: AssetCondition;
  legalEntityName: string;
  allocationType: AssetAllocationType;
  quantity: number;
  allocatedAtUtc: string;
  expectedReturnDate?: string | null;
  allocationStatus: string;
  confirmationStatus: AssetConfirmationStatus;
  confirmedAtUtc?: string | null;
  disputeReason?: string | null;
  transactionNo?: string | null;
  handoverNote?: string | null;
  handoverByName?: string | null;
  rowVersionBase64: string;
}

export interface MyAssetTransaction {
  id: string;
  transactionNo: string;
  transactionType: string;
  assetCode: string;
  assetName: string;
  quantity: number;
  conditionAfter?: string | null;
  confirmationStatus: AssetConfirmationStatus;
  confirmedAtUtc?: string | null;
  note?: string | null;
  performedAtUtc: string;
}

export interface MyAssetsOverview {
  hasEmployeeProfile: boolean;
  employeeId?: string | null;
  employeeCode?: string | null;
  employeeName?: string | null;
  defaultLegalEntityId?: string | null;
  allocations: MyAssetAllocation[];
  recentTransactions: MyAssetTransaction[];
  myRequests: MyAssetRequest[];
}

export interface MyAssetRequest {
  id: string;
  requestNo: string;
  legalEntityId: string;
  legalEntityName: string;
  requestType: AssetRequestType;
  targetEmployeeId: string;
  targetEmployeeCode: string;
  targetEmployeeName: string;
  neededByDate?: string | null;
  returnByDate?: string | null;
  reason: string;
  status: AssetRequestStatus;
  rejectionReason?: string | null;
  totalRequestedQty: number;
  totalFulfilledQty: number;
  categoriesSummary: string;
  createdAtUtc: string;
  rowVersionBase64: string;
}

export interface AssetRequestListQuery {
  searchTerm?: string;
  legalEntityId?: string;
  status?: string;
  requestType?: string;
  pendingOnly?: boolean;
  pageNumber: number;
  pageSize: number;
}

export interface AssetRequestListItem {
  id: string;
  requestNo: string;
  legalEntityId: string;
  legalEntityName: string;
  branchId?: string | null;
  branchName?: string | null;
  requestType: AssetRequestType;
  requesterEmployeeId: string;
  requesterEmployeeCode: string;
  requesterEmployeeName: string;
  targetEmployeeId: string;
  targetEmployeeCode: string;
  targetEmployeeName: string;
  targetOrgUnitId?: string | null;
  targetOrgUnitName?: string | null;
  neededByDate?: string | null;
  returnByDate?: string | null;
  reason: string;
  status: AssetRequestStatus;
  submittedAtUtc?: string | null;
  approvedByName?: string | null;
  approvedAtUtc?: string | null;
  totalRequestedQty: number;
  totalFulfilledQty: number;
  categoriesSummary: string;
  createdAtUtc: string;
  rowVersionBase64: string;
}

export interface AssetRequestItem {
  id: string;
  requestId: string;
  categoryId: string;
  categoryName: string;
  trackingMode: AssetTrackingMode;
  preferredModelName?: string | null;
  requestedQty: number;
  fulfilledQty: number;
  notes?: string | null;
  availableInStockQty: number;
  rowVersionBase64: string;
}

export interface AssetRequestAllocation {
  allocationId: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  serialNumber?: string | null;
  quantity: number;
  allocatedAtUtc: string;
  allocationStatus: string;
  confirmationStatus: AssetConfirmationStatus;
  transactionNo?: string | null;
}

export interface AssetRequestDetail extends AssetRequestListItem {
  approvalNote?: string | null;
  rejectedByName?: string | null;
  rejectedAtUtc?: string | null;
  rejectionReason?: string | null;
  cancelledByName?: string | null;
  cancelledAtUtc?: string | null;
  cancelReason?: string | null;
  createdByUserId?: string | null;
  items: AssetRequestItem[];
  allocations: AssetRequestAllocation[];
}

export interface AssetClearanceQuery {
  searchTerm?: string;
  legalEntityId?: string;
  clearanceStatus?: string;
  openOnly?: boolean;
  pageNumber: number;
  pageSize: number;
}

export interface AssetClearanceItem {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  offboardingCaseId: string;
  offboardingCaseNumber: string;
  offboardingStatus: string;
  lastWorkingDay: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  allocationId: string;
  allocatedQuantity: number;
  assetId: string;
  assetCode: string;
  assetName: string;
  serialNumber?: string | null;
  clearanceStatus: AssetClearanceStatus;
  resolutionNote?: string | null;
  compensationAmount?: number | null;
  resolvedByName?: string | null;
  resolvedAtUtc?: string | null;
  createdAtUtc: string;
  rowVersionBase64: string;
}

export const ASSET_STATUS_LABELS: Record<string, string> = {
  Draft: 'Nháp',
  InStock: 'Trong kho',
  Reserved: 'Đã giữ chỗ',
  Allocated: 'Đang sử dụng',
  OnLoan: 'Cho mượn tạm',
  InMaintenance: 'Đang bảo trì',
  PendingDisposal: 'Chờ thanh lý',
  Disposed: 'Đã thanh lý',
  Lost: 'Thất lạc',
  WrittenOff: 'Đã ghi giảm',
};

export const ASSET_CONDITION_LABELS: Record<string, string> = {
  New: 'Mới 100%',
  Good: 'Tốt',
  Fair: 'Trung bình',
  Damaged: 'Hư hỏng',
  Unusable: 'Không dùng được',
};

export const TRACKING_MODE_LABELS: Record<string, string> = {
  Serialized: 'Định danh đơn chiếc',
  QuantityPooled: 'Theo số lượng / lô',
  SeatLicense: 'Bản quyền / Seat',
};

export const ALLOCATION_TYPE_LABELS: Record<string, string> = {
  Assigned: 'Giao sử dụng lâu dài',
  TemporaryLoan: 'Cho mượn tạm',
};

export const CONFIRMATION_STATUS_LABELS: Record<string, string> = {
  NotRequired: 'Không yêu cầu ký',
  Pending: 'Chờ ký nhận',
  Confirmed: 'Đã ký nhận',
  Disputed: 'Khiếu nại sai lệch',
  Cancelled: 'Đã hủy',
};

export const TRANSACTION_TYPE_LABELS: Record<string, string> = {
  StockIn: 'Nhập kho',
  Allocate: 'Cấp phát',
  LoanOut: 'Cho mượn tạm',
  Return: 'Thu hồi về kho',
  Transfer: 'Điều chuyển',
  ReportLost: 'Báo mất',
  MaintenanceOut: 'Xuất bảo trì',
  MaintenanceIn: 'Nhập sau bảo trì',
  Dispose: 'Thanh lý / Ghi giảm',
};

export const CLEARANCE_STATUS_LABELS: Record<string, string> = {
  PendingReturn: 'Chờ thu hồi',
  ReturnedGood: 'Đã trả (tốt)',
  ReturnedDamaged: 'Đã trả (hỏng)',
  Compensated: 'Mất / Đã bồi thường',
  Waived: 'Miễn thu hồi',
  Cancelled: 'Đã hủy',
};

export const ASSET_REQUEST_TYPE_LABELS: Record<string, string> = {
  NewAllocation: 'Cấp phát mới',
  TemporaryLoan: 'Mượn tạm có hạn',
  Replacement: 'Đổi / Thay thế thiết bị',
};

export const ASSET_REQUEST_STATUS_LABELS: Record<string, string> = {
  Draft: 'Nháp',
  Submitted: 'Chờ phê duyệt',
  Approved: 'Đã duyệt · Chờ xuất kho',
  PartiallyFulfilled: 'Đang xuất kho một phần',
  Fulfilled: 'Đã cấp phát đủ',
  Rejected: 'Từ chối',
  Cancelled: 'Đã hủy',
};
