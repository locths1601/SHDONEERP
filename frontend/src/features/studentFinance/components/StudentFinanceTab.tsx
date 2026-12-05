import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useAuthStore } from '../../../stores/authStore';
import { useStudentInvoices } from '../hooks';
import { STUDENT_INVOICE_PERMISSIONS, StudentSchoolInvoice, formatMoney } from '../types';
import { SponsorshipPanel } from './SponsorshipPanel';
import { InvoiceEditorModal, InvoiceStatusModal, InvoiceTable } from './InvoiceComponents';

interface Props {
  partyId: string;
  canManage?: boolean;
}

/** Tab "Tài chính & Invoice" trong Xem nhanh học viên: tài chính bảo lãnh (G20) + invoice học phí (G25). */
export const StudentFinanceTab: React.FC<Props> = ({ partyId, canManage }) => {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewInvoice = hasPermission(STUDENT_INVOICE_PERMISSIONS.view);
  const canManageInvoice = hasPermission(STUDENT_INVOICE_PERMISSIONS.manage);
  const canConfirmPayment = hasPermission(STUDENT_INVOICE_PERMISSIONS.confirmPayment);

  return (
    <div className="space-y-5">
      <SponsorshipPanel partyId={partyId} canManage={canManage} />
      {canViewInvoice && (
        <StudentInvoiceSection partyId={partyId} canManage={canManageInvoice} canConfirmPayment={canConfirmPayment} />
      )}
    </div>
  );
};

const StudentInvoiceSection: React.FC<{ partyId: string; canManage: boolean; canConfirmPayment: boolean }> = ({ partyId, canManage, canConfirmPayment }) => {
  const { data, isLoading, isError, error, refetch } = useStudentInvoices(partyId);
  const [editing, setEditing] = useState<StudentSchoolInvoice | null | undefined>(undefined);
  const [statusOf, setStatusOf] = useState<StudentSchoolInvoice | null>(null);
  const items = data?.items ?? [];

  return (
    <section aria-labelledby="invoice-title" className="space-y-2">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h3 id="invoice-title" className="text-sm font-semibold text-slate-800 dark:text-slate-100">Invoice & thanh toán học phí</h3>
          {data && data.summary.totalCount > 0 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Còn phải thanh toán {formatMoney(data.summary.outstandingVnd)} · Đã thanh toán {formatMoney(data.summary.paidVnd)}
            </p>
          )}
        </div>
        {canManage && (
          <Button size="sm" variant="primary" onClick={() => setEditing(null)}>
            <Plus className="w-3.5 h-3.5 mr-1" aria-hidden /> Ghi nhận invoice
          </Button>
        )}
      </div>

      <InvoiceTable
        items={items}
        canManage={canManage}
        canConfirmPayment={canConfirmPayment}
        onEdit={(inv) => setEditing(inv)}
        onChangeStatus={(inv) => setStatusOf(inv)}
        gridStorageKey="student_invoices_tab"
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="Chưa có invoice học phí trường"
        emptyDescription={canManage ? 'Ghi nhận invoice khi trường gửi thông báo học phí.' : 'Học viên chưa có invoice nào.'}
        emptyAction={
          canManage ? (
            <Button size="sm" variant="primary" onClick={() => setEditing(null)} icon={<Plus className="w-3.5 h-3.5" aria-hidden />}>
              Ghi nhận invoice
            </Button>
          ) : undefined
        }
      />

      <InvoiceEditorModal isOpen={editing !== undefined} partyId={partyId} invoice={editing ?? null} onClose={() => setEditing(undefined)} />
      <InvoiceStatusModal invoice={statusOf} canManage={canManage} canConfirmPayment={canConfirmPayment} onClose={() => setStatusOf(null)} />
    </section>
  );
};
