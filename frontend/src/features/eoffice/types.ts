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
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
}

export interface SaveEOfficeLegalEntitySettingRequest {
  unitAbbreviation: string | null;
  roomBookingStartMinutes: number;
  roomBookingEndMinutes: number;
  rowVersionBase64: string | null;
}
