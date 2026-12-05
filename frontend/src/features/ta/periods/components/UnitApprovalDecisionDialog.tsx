import { useEffect, useState } from 'react';
import { ConfirmDialog, Textarea } from '@/components/common';
import { ConfirmConflictNote, formatNumberVi } from '../../shared';
import { UNIT_APPROVAL_COMMENT_MAX_LENGTH } from '../constants';
import type { TaPeriodApproval } from '../types';
import { formatPeriodRange } from '../utils/periods';
import { UnitApprovalStatusBadge } from './UnitApprovalStatusBadge';

export type UnitDecisionKind = 'approve' | 'reject';

interface Props {
  approval: TaPeriodApproval | null;
  kind: UnitDecisionKind;
  /** Dữ liệu đơn vị vừa được tải lại sau xung đột phiên bản (409). */
  conflict: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (comment: string | null) => void;
}

const COMMENT_ID = 'ta-unit-approval-comment';

/** Lỗi của ô ý kiến: từ chối bắt buộc có lý do (máy chủ kiểm lại — COMMENT_REQUIRED). */
export function unitDecisionCommentError(kind: UnitDecisionKind, comment: string): string | undefined {
  if (kind === 'reject' && !comment.trim()) return 'Phải ghi lý do từ chối để HR biết cần sửa gì.';
  if (comment.trim().length > UNIT_APPROVAL_COMMENT_MAX_LENGTH) return `Ý kiến tối đa ${UNIT_APPROVAL_COMMENT_MAX_LENGTH} ký tự.`;
  return undefined;
}

/**
 * Hộp thoại duyệt / từ chối bảng công của một đơn vị. Nêu kỳ, đơn vị, số nhân viên; từ chối bắt buộc lý do. Xung đột phiên
 * bản: dữ liệu đơn vị được tải lại và hộp thoại giữ mở để xem lại trước khi xác nhận lần nữa.
 */
export function UnitApprovalDecisionDialog({ approval, kind, conflict, busy, onClose, onConfirm }: Props) {
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string>();

  useEffect(() => {
    setComment('');
    setCommentError(undefined);
  }, [approval?.id, kind]);

  const confirm = () => {
    const error = unitDecisionCommentError(kind, comment);
    if (error) {
      setCommentError(error);
      document.getElementById(COMMENT_ID)?.focus();
      return;
    }
    onConfirm(comment.trim() || null);
  };

  const reject = kind === 'reject';
  return (
    <ConfirmDialog
      isOpen={Boolean(approval)}
      onClose={onClose}
      isLoading={busy}
      title={reject ? 'Từ chối bảng công đơn vị' : 'Duyệt bảng công đơn vị'}
      variant={reject ? 'danger' : 'primary'}
      confirmLabel={reject ? 'Từ chối' : 'Duyệt'}
      onConfirm={confirm}
      description={
        approval ? (
          <div className="space-y-2">
            {conflict && <ConfirmConflictNote />}
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Đơn vị</dt>
              <dd className="min-w-0 truncate font-semibold text-foreground" title={approval.orgUnitName}>
                {approval.orgUnitName} <span className="font-mono font-normal text-muted-foreground">{approval.orgUnitCode}</span>
              </dd>
              <dt className="text-muted-foreground">Kỳ</dt>
              <dd className="min-w-0 truncate text-foreground">
                <span className="font-mono">{approval.periodCode}</span> · {formatPeriodRange({ fromDate: approval.periodFromDate, toDate: approval.periodToDate })}
              </dd>
              <dt className="text-muted-foreground">Nhân viên</dt>
              <dd className="tabular-nums text-foreground">{formatNumberVi(approval.employeeCount)}</dd>
              <dt className="text-muted-foreground">Trạng thái</dt>
              <dd>
                <UnitApprovalStatusBadge status={approval.status} />
              </dd>
            </dl>
            <p>
              {reject
                ? 'HR nhận lý do từ chối, xử lý rồi gửi duyệt lại. Kỳ chỉ khóa được khi mọi đơn vị đã duyệt.'
                : 'Xác nhận bảng công của đơn vị trong kỳ là đúng. Nếu dữ liệu công thay đổi sau đó, đơn vị quay về chờ duyệt.'}
            </p>
            <Textarea
              id={COMMENT_ID}
              label={reject ? 'Lý do từ chối *' : 'Ý kiến (không bắt buộc)'}
              rows={2}
              maxLength={UNIT_APPROVAL_COMMENT_MAX_LENGTH}
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                if (commentError) setCommentError(undefined);
              }}
              error={commentError}
              placeholder={reject ? 'Ví dụ: thiếu công ngày 12 của 2 nhân viên, kiểm tra lại log…' : undefined}
              aria-required={reject ? 'true' : undefined}
            />
          </div>
        ) : null
      }
    />
  );
}
