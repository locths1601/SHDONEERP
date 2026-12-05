import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

// Import trực tiếp file (không qua index) để tránh vòng lặp module
import { hrmProfileService } from '@/features/hrm-profile/api';
import { parseDraft, type DraftSnapshot } from './onboardingForm';

const AUTOSAVE_DELAY_MS = 2500;
const DRAFTS_KEY = ['hrm-onboarding-drafts'];

interface Options {
  /** Bản nháp mở lại từ danh sách (null = tiếp nhận mới). */
  draftId: string | null;
  enabled: boolean;
  /** Chuỗi JSON của trạng thái hiện tại. */
  snapshot: string;
  /** Đã có tên / SĐT / CCCD — chưa có thì không lưu. */
  meaningful: boolean;
  displayName: string;
  legalEntityId?: string;
  /** Đang gửi tiếp nhận — tạm dừng tự lưu. */
  paused: boolean;
  onLoaded: (draft: Omit<DraftSnapshot, 'v'>) => void;
}

/**
 * Bản nháp tiếp nhận (HRM-EMP-001 UX-08, DEC-E4-ONBOARDING-DRAFT): lưu ở máy chủ, chỉ người tạo thấy.
 * Tự lưu 2,5 giây sau khi ngừng gõ, lưu khi bấm "Lưu nháp" hoặc khi đóng nhầm; xóa khi tiếp nhận xong.
 */
export function useOnboardingDraft({ draftId, enabled, snapshot, meaningful, displayName, legalEntityId, paused, onLoaded }: Options) {
  const queryClient = useQueryClient();
  const [currentId, setCurrentId] = useState<string | null>(draftId);
  const [loaded, setLoaded] = useState(!draftId);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const lastSaved = useRef('');
  const inFlight = useRef(false);
  const finished = useRef(false);
  const idRef = useRef(currentId);
  idRef.current = currentId;

  // Mở lại bản nháp
  useEffect(() => {
    if (!draftId) return;
    let cancelled = false;
    hrmProfileService
      .getDraft(draftId)
      .then((d) => {
        if (cancelled) return;
        const parsed = parseDraft(d.payloadJson);
        onLoaded(parsed);
        setSavedAt(new Date(d.updatedAtUtc.endsWith('Z') ? d.updatedAtUtc : `${d.updatedAtUtc}Z`));
      })
      .catch(() => toast.error('Không mở được bản nháp — có thể đã bị xóa.'))
      .finally(() => !cancelled && setLoaded(true));
    return () => { cancelled = true; };
  }, [draftId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(
    async (silent: boolean) => {
      if (inFlight.current || finished.current || !meaningful) return;
      inFlight.current = true;
      setSaving(true);
      const payload = snapshot;
      try {
        const id = await hrmProfileService.saveDraft(idRef.current, {
          legalEntityId: legalEntityId || undefined, displayName, payloadJson: payload,
        });
        if (!idRef.current && id) setCurrentId(String(id));
        lastSaved.current = payload;
        setSavedAt(new Date());
        queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
        if (!silent) toast.success('Đã lưu nháp. Mở lại ở nút "Bản nháp" trên danh sách nhân sự.');
      } catch (err: any) {
        if (!silent) toast.error(err?.message || 'Không lưu được bản nháp.');
      } finally {
        inFlight.current = false;
        setSaving(false);
      }
    },
    [snapshot, meaningful, displayName, legalEntityId, queryClient]
  );

  // Bản nháp vừa mở: lần snapshot đầu tiên sau khi tải xong được coi là đã lưu
  useEffect(() => {
    if (loaded && draftId && !lastSaved.current) lastSaved.current = snapshot;
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = snapshot !== lastSaved.current;

  // Tự lưu khi ngừng gõ
  useEffect(() => {
    if (!enabled || !loaded || !meaningful || paused || !dirty) return;
    const t = window.setTimeout(() => void save(true), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [snapshot, enabled, loaded, meaningful, paused, dirty, save]);

  /** Gọi khi đóng màn: còn thay đổi chưa lưu thì lưu lặng lẽ và báo. */
  const saveOnClose = () => {
    if (meaningful && loaded && !finished.current && dirty) {
      void save(true);
      toast.info('Đã lưu nháp phần đang nhập.');
    }
  };

  /** Gọi khi tiếp nhận xong: dừng tự lưu và xóa bản nháp. */
  const finish = () => {
    finished.current = true;
    if (idRef.current) hrmProfileService.deleteDraft(idRef.current).catch(() => undefined);
    queryClient.invalidateQueries({ queryKey: DRAFTS_KEY });
  };

  const status = saving
    ? 'Đang lưu nháp…'
    : savedAt
      ? `Đã lưu nháp lúc ${savedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
      : '';

  return { loaded, save, saveOnClose, finish, status, saving };
}
