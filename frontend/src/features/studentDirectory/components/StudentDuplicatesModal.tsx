import React, { useState } from 'react';
import { CheckCircle2, Eye } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { formatDateOnly } from '../../../lib/utils';
import { useStudentDuplicates } from '../hooks/useStudentDirectory';

interface StudentDuplicatesModalProps {
  isOpen: boolean;
  legalEntityId?: string;
  onClose: () => void;
  onViewStudent: (partyId: string) => void;
}

type SeverityTab = 'all' | 'Confirmed' | 'Suspected';

const SEVERITY_OPTIONS: { value: SeverityTab; label: string }[] = [
  { value: 'all', label: 'Tất cả mức độ' },
  { value: 'Confirmed', label: 'Trùng xác nhận' },
  { value: 'Suspected', label: 'Nghi vấn trùng' },
];

interface PartySideProps {
  fullName: string;
  code: string;
  dateOfBirth?: string | null;
  phone?: string | null;
  email?: string | null;
  onView: () => void;
}

const PartySide: React.FC<PartySideProps> = ({ fullName, code, dateOfBirth, phone, email, onView }) => (
  <div className="min-w-0 space-y-1">
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 truncate font-semibold text-slate-900 dark:text-slate-100" title={fullName}>
        {fullName}
      </span>
      <Button
        variant="ghost"
        size="xs"
        className="shrink-0 text-sky-600 hover:text-sky-700 dark:text-sky-400"
        onClick={onView}
        icon={<Eye className="h-3.5 w-3.5" />}
        aria-label={`Xem hồ sơ 360° của ${fullName}`}
      >
        Xem 360°
      </Button>
    </div>
    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
      Mã: {code} • Sinh: {dateOfBirth ? formatDateOnly(dateOfBirth) : '—'}
    </div>
    <div className="truncate text-[11px] text-slate-600 dark:text-slate-300">SĐT: {phone || '—'}</div>
    <div className="truncate text-[11px] text-slate-600 dark:text-slate-300" title={email || undefined}>
      Email: {email || '—'}
    </div>
  </div>
);

export const StudentDuplicatesModal: React.FC<StudentDuplicatesModalProps> = ({
  isOpen,
  legalEntityId,
  onClose,
  onViewStudent,
}) => {
  const [severityTab, setSeverityTab] = useState<SeverityTab>('all');
  const severityFilter = severityTab === 'all' ? undefined : severityTab;

  const { data: duplicates = [], isLoading, isError, error, refetch } = useStudentDuplicates(
    legalEntityId,
    severityFilter,
    isOpen
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Trung tâm Quản trị Trùng lặp Hồ sơ"
      description="Rà soát và so sánh các cặp hồ sơ học viên có dấu hiệu trùng khớp về Số điện thoại, Email, Số CMND/CCCD hoặc Họ tên + Ngày sinh."
      size="3xl"
      footer={
        <>
          <span className="mr-auto text-xs text-slate-500 dark:text-slate-400">
            Tổng cộng: <strong className="tabular-nums">{duplicates.length}</strong> cặp hồ sơ nghi vấn
          </span>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="border-b border-slate-100 pb-2 dark:border-slate-800">
          <ChoiceButtons<SeverityTab>
            ariaLabel="Lọc theo mức độ trùng lặp"
            size="sm"
            value={severityTab}
            options={SEVERITY_OPTIONS}
            onChange={setSeverityTab}
          />
        </div>

        {isLoading ? (
          <div role="status" aria-label="Đang phân tích các cặp hồ sơ trùng lặp">
            <BlockSkeleton blocks={3} />
          </div>
        ) : isError ? (
          <QueryErrorState
            error={error}
            title="Không tải được danh sách hồ sơ trùng lặp"
            onRetry={() => refetch()}
            compact
          />
        ) : duplicates.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-8 w-8 text-emerald-500" />}
            title={severityTab === 'all' ? 'Không phát hiện cặp hồ sơ nào trùng lặp' : 'Không có cặp hồ sơ ở mức độ này'}
            description={
              severityTab === 'all'
                ? 'Dữ liệu học viên hiện tại sạch và nhất quán.'
                : 'Thử chọn "Tất cả mức độ" để xem toàn bộ các cặp nghi vấn.'
            }
            action={
              severityTab === 'all' ? undefined : { label: 'Xem tất cả mức độ', onClick: () => setSeverityTab('all') }
            }
          />
        ) : (
          <ul className="space-y-3">
            {duplicates.map((pair, idx) => {
              const confirmed = pair.matchSeverity === 'Confirmed';
              return (
                <li
                  key={`${pair.primaryPartyId}-${pair.duplicatePartyId}-${idx}`}
                  className="space-y-2.5 rounded-lg border border-rose-200 bg-rose-50/20 p-3 dark:border-rose-900/60 dark:bg-rose-950/10"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <StatusBadge
                      status={pair.matchSeverity || 'Suspected'}
                      label={confirmed ? 'Trùng xác nhận' : 'Nghi vấn trùng'}
                      tone={confirmed ? 'danger' : 'warning'}
                      size="sm"
                    />
                    <span className="min-w-0 truncate font-medium text-rose-700 dark:text-rose-300" title={pair.matchReason ?? undefined}>
                      {pair.matchReason}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
                    <PartySide
                      fullName={pair.primaryFullName}
                      code={pair.primaryCode}
                      dateOfBirth={pair.primaryDateOfBirth}
                      phone={pair.primaryPhone}
                      email={pair.primaryEmail}
                      onView={() => onViewStudent(pair.primaryPartyId)}
                    />
                    <div className="border-t border-slate-100 pt-2 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0 dark:border-slate-800">
                      <PartySide
                        fullName={pair.duplicateFullName}
                        code={pair.duplicateCode}
                        dateOfBirth={pair.duplicateDateOfBirth}
                        phone={pair.duplicatePhone}
                        email={pair.duplicateEmail}
                        onView={() => onViewStudent(pair.duplicatePartyId)}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
};
