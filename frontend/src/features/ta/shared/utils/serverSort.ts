/**
 * Sắp xếp phía server cho lưới phân trang: trạng thái nằm trên URL (`sort` = khóa cột, `dir` = 'desc' khi giảm dần)
 * để giữ được khi tải lại / chia sẻ liên kết (Rule 50 — DO #6). Chỉ các cột có trong bảng ánh xạ mới được gửi lên API;
 * SP lại kiểm tra theo whitelist riêng nên giá trị lạ trên URL không gây lỗi.
 */
export type ServerSortMap = Readonly<Record<string, string>>;

export interface ServerSort {
  /** Khóa cột của lưới đang sắp xếp; undefined = thứ tự mặc định của server. */
  columnKey?: string;
  direction: 'asc' | 'desc';
  /** Tham số gửi API. */
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

export const readServerSort = (params: URLSearchParams, map: ServerSortMap): ServerSort => {
  const key = params.get('sort') ?? '';
  const serverColumn = Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
  if (!serverColumn) return { direction: 'asc' };
  const direction = params.get('dir') === 'desc' ? 'desc' : 'asc';
  return { columnKey: key, direction, sortBy: serverColumn, sortOrder: direction === 'desc' ? 'DESC' : 'ASC' };
};

/** Bản vá URL khi người dùng đổi / bỏ sắp xếp trên lưới. Đổi sắp xếp luôn quay về trang 1. */
export const serverSortPatch = (
  next: { field: string; direction: 'asc' | 'desc' },
  map: ServerSortMap
): Record<string, string | null> => {
  const sortable = Boolean(next.field) && Object.prototype.hasOwnProperty.call(map, next.field);
  return {
    sort: sortable ? next.field : null,
    dir: sortable && next.direction === 'desc' ? 'desc' : null,
    page: null,
  };
};
