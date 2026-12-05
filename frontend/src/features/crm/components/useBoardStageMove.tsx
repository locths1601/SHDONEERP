import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { crmOpportunityService } from '../opportunityService';
import { OPPORTUNITY_KEYS, previewTransition, toastOpportunityError, useTransitionOpportunity } from '../opportunityHooks';
import { buildTransitionRequest, decideStageClick, gateFailuresFromError, resolveRequirements, type EffectiveRequirement } from '../opportunityHelpers';
import type { CrmOpportunityDto, CrmStageGatePreviewDto } from '../opportunityTypes';
import { canDropOnColumn, moveCardOnBoard } from '../viewHelpers';
import { VIEW_KEYS } from '../viewHooks';
import type { CrmBoardDto, CrmOpportunityRowDto } from '../viewTypes';
import { StageGatePopup } from './StageGatePopup';

const codeOf = (err: unknown) => (err as { code?: string } | null)?.code;

/**
 * Kéo thả / "Chuyển giai đoạn…" trên board = luồng FEAT-13 như trang chi tiết:
 * di chuyển lạc quan → preview gate → đủ điều kiện & không cần nhập → chuyển ngay (có cảnh báo không chặn → hỏi xác nhận);
 * cần nhập / thiếu điều kiện → mở StageGatePopup. Huỷ hoặc lỗi → hoàn tác + toast.
 */
export const useBoardStageMove = (boardKey: readonly unknown[]) => {
  const qc = useQueryClient();
  const transition = useTransitionOpportunity();
  const snapshotRef = useRef<CrmBoardDto | null>(null);
  const transitionedRef = useRef(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [popup, setPopup] = useState<{ opp: CrmOpportunityDto; preview: CrmStageGatePreviewDto } | null>(null);
  const [confirm, setConfirm] = useState<{ card: CrmOpportunityRowDto; preview: CrmStageGatePreviewDto; warnings: EffectiveRequirement[] } | null>(null);

  const rollback = () => {
    if (snapshotRef.current) qc.setQueryData(boardKey, snapshotRef.current);
    snapshotRef.current = null;
    setPendingId(null);
  };

  const finalize = () => {
    snapshotRef.current = null;
    setPendingId(null);
    void qc.invalidateQueries({ queryKey: VIEW_KEYS.boardAll });
    void qc.invalidateQueries({ queryKey: VIEW_KEYS.listAll });
  };

  const fetchDetail = (id: string) => qc.fetchQuery({ queryKey: OPPORTUNITY_KEYS.detail(id), queryFn: () => crmOpportunityService.get(id), staleTime: 0 });

  const openPopup = async (card: CrmOpportunityRowDto, preview: CrmStageGatePreviewDto) => {
    try {
      const opp = await fetchDetail(card.id);
      transitionedRef.current = false;
      setPopup({ opp, preview });
    } catch (err) {
      rollback();
      toastOpportunityError(err, 'Không tải được cơ hội để kiểm tra điều kiện.');
    }
  };

  const runTransition = async (card: CrmOpportunityRowDto, preview: CrmStageGatePreviewDto) => {
    try {
      await transition.mutateAsync({
        id: card.id,
        payload: buildTransitionRequest({ toStageCode: preview.toStageCode, rowVersion: card.rowVersion, fieldValues: {}, checklistDrafts: {}, needsLostReason: false }),
      });
      toast.success(`Đã chuyển ${card.opportunityCode} sang ${preview.toStageName}`);
      finalize();
    } catch (err) {
      if (gateFailuresFromError(err).length || codeOf(err) === 'CRM_STAGE_GATE_FAILED') {
        // Điều kiện đổi kể từ lúc xem trước → mở popup với kết quả mới (thẻ vẫn ở cột đích cho tới khi huỷ).
        toastOpportunityError(err, 'Chưa đủ điều kiện chuyển giai đoạn.');
        try {
          const fresh = await previewTransition(card.id, { toStageCode: preview.toStageCode, fieldValues: {} });
          await openPopup(card, fresh);
        } catch (e) {
          rollback();
          toastOpportunityError(e, 'Không kiểm tra được điều kiện chuyển giai đoạn.');
        }
        return;
      }
      rollback();
      toastOpportunityError(err, 'Không chuyển được giai đoạn.');
      if (codeOf(err) === 'CONCURRENCY_CONFLICT') void qc.invalidateQueries({ queryKey: VIEW_KEYS.boardAll });
    }
  };

  /** Bắt đầu chuyển `card` sang cột `toStageCode`. */
  const startMove = async (card: CrmOpportunityRowDto, toStageCode: string) => {
    if (pendingId) {
      toast.info('Đang xử lý lần chuyển trước, vui lòng đợi.');
      return;
    }
    const current = qc.getQueryData<CrmBoardDto>(boardKey);
    if (!current) return;
    const rejection = canDropOnColumn(current, card.id, toStageCode);
    if (rejection === 'legacy-target') {
      toast.warning('Không thể chuyển vào cột “Phiên bản cũ”.');
      return;
    }
    if (rejection) return;
    const next = moveCardOnBoard(current, card.id, toStageCode);
    if (!next) return;
    await qc.cancelQueries({ queryKey: boardKey });
    snapshotRef.current = current;
    qc.setQueryData(boardKey, next);
    setPendingId(card.id);

    let preview: CrmStageGatePreviewDto;
    try {
      preview = await previewTransition(card.id, { toStageCode, fieldValues: {} });
    } catch (err) {
      rollback();
      toastOpportunityError(err, 'Không kiểm tra được điều kiện chuyển giai đoạn.');
      return;
    }
    const decision = decideStageClick(preview);
    if (decision === 'not-allowed') {
      rollback();
      toast.warning(`Pipeline không cho phép chuyển sang “${preview.toStageName}” từ giai đoạn hiện tại.`);
    } else if (decision === 'forbidden') {
      rollback();
      toast.error(`Bạn không có quyền chuyển sang “${preview.toStageName}”.`);
    } else if (decision === 'direct') {
      const warnings = resolveRequirements(preview.requirements).filter((r) => r.effectiveStatus === 'Fail' && !r.isBlocking);
      // Chốt thành công từ một cú thả thẻ luôn hỏi lại (đóng cơ hội là bước khó hoàn tác)
      if (warnings.length || preview.toCategory === 'Won') setConfirm({ card, preview, warnings });
      else await runTransition(card, preview);
    } else {
      await openPopup(card, preview);
    }
  };

  const dialogs = (
    <>
      {popup && (
        <StageGatePopup
          key={`${popup.opp.id}:${popup.preview.toStageCode}`}
          opportunity={popup.opp}
          preview={popup.preview}
          onClose={() => {
            if (!transitionedRef.current) rollback();
            setPopup(null);
          }}
          onTransitioned={() => {
            transitionedRef.current = true;
            finalize();
          }}
          onReload={async () => {
            const opp = await fetchDetail(popup.opp.id);
            setPopup((p) => (p ? { ...p, opp } : p));
            return opp;
          }}
        />
      )}
      <ConfirmDialog
        isOpen={Boolean(confirm)}
        title={`Chuyển sang “${confirm?.preview.toStageName ?? ''}”?`}
        message={
          <div className="space-y-2">
            <p>
              {confirm?.warnings.length
                ? `Cơ hội ${confirm?.card.opportunityCode} đủ điều kiện chuyển giai đoạn nhưng còn cảnh báo:`
                : `Cơ hội ${confirm?.card.opportunityCode} sẽ được chốt thành công và đóng lại.`}
            </p>
            {Boolean(confirm?.warnings.length) && (
            <ul className="rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 px-3 py-2 text-xs list-disc pl-6 space-y-0.5">
              {(confirm?.warnings ?? []).map((w, i) => (
                <li key={i}>{w.message || w.requirementType}</li>
              ))}
            </ul>
            )}
          </div>
        }
        confirmLabel="Chuyển giai đoạn"
        variant="warning"
        loading={transition.isPending}
        onClose={() => {
          if (transition.isPending) return;
          setConfirm(null);
          rollback();
        }}
        onConfirm={() => {
          const c = confirm;
          if (!c) return;
          setConfirm(null);
          void runTransition(c.card, c.preview);
        }}
      />
    </>
  );

  return { startMove: (card: CrmOpportunityRowDto, toStageCode: string) => void startMove(card, toStageCode), pendingId, dialogs };
};
