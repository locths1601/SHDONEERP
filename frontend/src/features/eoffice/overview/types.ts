/** Ô đếm Tổng quan Văn phòng số (GET /eoffice/overview/counts, SP sp_EOffice_Overview_GetCounts). */
export interface EOfficeOverviewCounts {
  canMeeting: boolean;
  canNewsfeed: boolean;
  canReviewNewsfeed: boolean;
  canStationery: boolean;
  canIssueStationery: boolean;
  canManageStationery: boolean;
  canIncoming: boolean;
  canAssignIncoming: boolean;
  canOutgoing: boolean;
  meetingsToday: number;
  pendingInvitations: number;
  unconfirmedPosts: number;
  newsfeedReviewPending: number;
  stationeryMyPending: number;
  stationeryToIssue: number;
  stationeryLowStock: number;
  incomingMine: number;
  incomingMineOverdue: number;
  incomingToAssign: number;
  outgoingMine: number;
  /** yyyy-MM-dd theo giờ Việt Nam. */
  today: string;
}
