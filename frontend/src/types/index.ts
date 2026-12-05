import * as React from 'react';

export interface BreadcrumbItem {
  /** Nhãn hiển thị. */
  label: string;
  /** Đường dẫn điều hướng (bỏ trống cho mục hiện tại). */
  href?: string;
  /** Icon tuỳ chọn hiển thị trước nhãn. */
  icon?: React.ReactNode;
  /**
   * Xử lý khi click vào crumb. Dùng cho các crumb điều hướng bằng callback
   * (ví dụ đóng drawer) thay vì điều hướng bằng `href`.
   */
  onClick?: () => void;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[] | null;
  };
  traceId?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string | null;
  traceId?: string;
}
