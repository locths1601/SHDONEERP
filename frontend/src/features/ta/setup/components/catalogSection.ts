import type { TaForm } from '../../shared';

/** Props chung của các khối trường riêng từng danh mục trong ngăn kéo. */
export interface CatalogSectionProps<TItem = unknown> {
  form: TaForm;
  /** Pháp nhân của mục (null = dùng chung) — dùng lọc lựa chọn tham chiếu cùng phạm vi. */
  scopeLegalEntityId: string | null;
  isOpen: boolean;
  /** Mục đang sửa (để giữ lựa chọn hiện tại dù đã ngừng dùng). */
  item: TItem | null;
}
