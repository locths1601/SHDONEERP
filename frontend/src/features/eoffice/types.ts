/** Một dòng cài đặt chung Văn phòng số — mỗi pháp nhân người dùng được quản lý một dòng (EO-01). */
export interface EOfficeLegalEntitySetting {
  legalEntityId: string;
  legalEntityCode: string;
  legalEntityName: string;
  id: string | null;
  /** false = pháp nhân chưa lưu cài đặt, đang mang giá trị mặc định. */
  hasSetting: boolean;
  unitAbbreviation: string | null;
  roomBookingStartMinutes: number;
  roomBookingEndMinutes: number;
  /** Bảng tin (EO-19): bài cần duyệt trước khi đăng. */
  newsfeedRequireApproval: boolean;
  /** Bảng tin: cho phép bình luận (tắt thì tắt mọi bài của pháp nhân). */
  newsfeedAllowComments: boolean;
  /** Bảng tin: người có quyền duyệt tự đăng không cần duyệt. */
  newsfeedApproverSelfPublish: boolean;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
}

export interface SaveEOfficeLegalEntitySettingRequest {
  unitAbbreviation: string | null;
  roomBookingStartMinutes: number;
  roomBookingEndMinutes: number;
  newsfeedRequireApproval: boolean;
  newsfeedAllowComments: boolean;
  newsfeedApproverSelfPublish: boolean;
  rowVersionBase64: string | null;
}
