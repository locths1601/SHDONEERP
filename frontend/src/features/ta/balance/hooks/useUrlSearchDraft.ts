import { useCallback, useEffect, useRef, useState } from 'react';

const DEBOUNCE_MS = 300;

/**
 * Ô tìm kiếm của lưới phân trang phía server: gõ tại chỗ, đẩy từ khoá lên URL (`q`) sau một nhịp để không gọi API
 * theo từng phím; URL đổi từ bên ngoài (gỡ chip, Back) thì ô tìm đồng bộ lại. Đổi từ khoá luôn về trang 1.
 * (Cùng cách làm với lưới hồ sơ chấm công của khu vực Log — khu vực đó không công khai hook này.)
 */
export function useUrlSearchDraft(searchTerm: string, updateParams: (patch: Record<string, string | null>) => void) {
  const [draft, setDraft] = useState(searchTerm);
  const pushed = useRef(searchTerm);
  const updateParamsRef = useRef(updateParams);
  updateParamsRef.current = updateParams;

  useEffect(() => {
    if (searchTerm !== pushed.current) {
      pushed.current = searchTerm;
      setDraft(searchTerm);
    }
  }, [searchTerm]);

  useEffect(() => {
    if (draft === pushed.current) return;
    const timer = window.setTimeout(() => {
      pushed.current = draft;
      updateParamsRef.current({ q: draft.trim() ? draft : null, page: null });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft]);

  /** Xoá ô tìm ngay (không chờ nhịp) — gọi kèm bản vá URL của nơi dùng (vd. xoá cả bộ lọc). */
  const clear = useCallback((extraPatch: Record<string, string | null> = {}) => {
    pushed.current = '';
    setDraft('');
    updateParamsRef.current({ ...extraPatch, q: null, page: null });
  }, []);

  return { draft, setDraft, clear };
}
