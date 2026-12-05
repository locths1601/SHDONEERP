import { formatUtcDateOnly } from '@/lib/utils';
import React, { useState } from 'react';
import {
  Key,
  Globe,
  ExternalLink,
  Code,
  Tag,
  Calendar,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { SideDrawer, ConfirmDialog } from '../../../components/common/Modal';
import { Button } from '../../../components/common/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { BlockSkeleton } from '../../../components/common/QueryState';
import { Can } from '../../../components/common/AuthGuards';
import { useFeature, useRemoveFeatureAction } from '../hooks/useModuleRegistry';
import {
  FeatureStatus,
  FeatureType,
  DataClassification,
  FeatureActionPermission,
} from '../types/moduleRegistry';
import { ActionMappingDrawer } from './ActionMappingDrawer';

interface FeatureDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  featureId: string | null;
  onEdit?: () => void;
}

const STATUS_LABELS: Record<FeatureStatus, string> = {
  Active: 'Hoạt động (Active)',
  Beta: 'Thử nghiệm (Beta)',
  Deprecated: 'Sắp khai tử (Deprecated)',
  Disabled: 'Vô hiệu hóa (Disabled)',
};

const TYPE_LABELS: Record<FeatureType, { label: string; tone: 'info' | 'purple' | 'warning' | 'neutral' }> = {
  Screen: { label: 'Màn hình (Screen)', tone: 'info' },
  Component: { label: 'Thành phần (Component)', tone: 'purple' },
  Report: { label: 'Báo cáo (Report)', tone: 'warning' },
  Api: { label: 'API Endpoint', tone: 'info' },
  BusinessProcess: { label: 'Nghiệp vụ (Process)', tone: 'purple' },
  Service: { label: 'Dịch vụ (Service)', tone: 'neutral' },
};

const CLS_LABELS: Record<DataClassification, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' }> = {
  Public: { label: 'Công khai (Public)', tone: 'success' },
  Internal: { label: 'Nội bộ (Internal)', tone: 'info' },
  Confidential: { label: 'Bảo mật (Confidential)', tone: 'warning' },
  Restricted: { label: 'Tuyệt mật (Restricted)', tone: 'danger' },
};

export const FeatureDetailDrawer: React.FC<FeatureDetailDrawerProps> = ({
  isOpen,
  onClose,
  featureId,
  onEdit,
}) => {
  const { data: feature, isLoading } = useFeature(featureId);
  const removeActionMutation = useRemoveFeatureAction();

  const [actionDrawerOpen, setActionDrawerOpen] = useState(false);
  const [editingAction, setEditingAction] = useState<FeatureActionPermission | null>(null);
  const [deletingAction, setDeletingAction] = useState<FeatureActionPermission | null>(null);

  const handleDeleteActionConfirm = async () => {
    if (!featureId || !deletingAction) return;
    try {
      await removeActionMutation.mutateAsync({
        featureId,
        actionMappingId: deletingAction.id,
      });
      setDeletingAction(null);
    } catch {
      // toast handled in hook
    }
  };

  return (
    <>
      <SideDrawer
        isOpen={isOpen}
        onClose={onClose}
        title="Chi tiết Tính năng & Phân quyền"
        subtitle={feature ? `${feature.moduleCode} / ${feature.code}` : undefined}
        footer={
          <div className="flex items-center justify-between w-full">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {feature?.actions?.length || 0} hành động được thiết lập
            </span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>
                Đóng
              </Button>
              <Can permission="system.feature.manage">
                {onEdit && (
                  <Button variant="primary" onClick={onEdit}>
                    Chỉnh sửa thông tin
                  </Button>
                )}
              </Can>
            </div>
          </div>
        }
      >
        {isLoading ? (
          <BlockSkeleton blocks={3} />
        ) : !feature ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Không tìm thấy thông tin tính năng.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Header info card */}
            <div className="p-4 bg-slate-50/80 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 rounded">
                      {feature.code}
                    </span>
                    <StatusBadge
                      status={feature.featureType}
                      label={TYPE_LABELS[feature.featureType]?.label ?? feature.featureType}
                      tone={TYPE_LABELS[feature.featureType]?.tone ?? 'neutral'}
                      size="sm"
                    />
                    <StatusBadge
                      status={feature.status}
                      label={STATUS_LABELS[feature.status] ?? feature.status}
                      size="sm"
                    />
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-2">{feature.name}</h3>
                </div>
                <div className="text-right">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Thuộc phân hệ</span>
                  <span className="text-sm font-semibold text-blue-600 dark:text-sky-400 font-mono">
                    {feature.moduleCode} - {feature.moduleName}
                  </span>
                </div>
              </div>

              {feature.description && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                  {feature.description}
                </p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Đội ngũ phụ trách:</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{feature.ownerTeam || 'Chưa gán'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Phân loại dữ liệu:</span>
                  <span className="mt-0.5 block">
                    <StatusBadge
                      status={feature.dataClassification}
                      label={CLS_LABELS[feature.dataClassification]?.label ?? feature.dataClassification}
                      tone={CLS_LABELS[feature.dataClassification]?.tone ?? 'neutral'}
                      size="sm"
                    />
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Thứ tự hiển thị:</span>
                  <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">{feature.orderIndex}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Phạm vi toàn hệ thống:</span>
                  <span className={`font-semibold ${feature.isEnabledGlobal ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                    {feature.isEnabledGlobal ? 'Có kích hoạt' : 'Tùy chọn'}
                  </span>
                </div>
              </div>
            </div>

            {/* Technical Metadata */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Thông số Kỹ thuật & Routing
              </h4>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    Frontend Route Path
                  </span>
                  <code className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-slate-800 dark:text-slate-200">
                    {feature.routePath || 'N/A'}
                  </code>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                    Backend API Endpoint
                  </span>
                  <code className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-blue-700 dark:text-sky-300">
                    {feature.apiEndpoint || 'N/A'}
                  </code>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Code className="w-3.5 h-3.5 text-slate-400" />
                    Component Key
                  </span>
                  <code className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-purple-700 dark:text-purple-300">
                    {feature.componentKey || 'N/A'}
                  </code>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-slate-400" />
                    Supported Actions (CSVs)
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 font-mono">
                    {feature.supportedActions || 'view, create, edit, delete'}
                  </span>
                </div>
              </div>
            </div>

            {/* Actions & Permission Mappings */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Key className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                    Hành động & Ánh xạ Mã quyền (GBAC)
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Mỗi tính năng định nghĩa các hành động cụ thể và liên kết tới mã quyền kiểm soát truy cập
                  </p>
                </div>
                <Can permission="system.feature.manage">
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<Plus className="w-3.5 h-3.5" />}
                    onClick={() => {
                      setEditingAction(null);
                      setActionDrawerOpen(true);
                    }}
                  >
                    Thêm hành động
                  </Button>
                </Can>
              </div>

              {!feature.actions || feature.actions.length === 0 ? (
                <div className="p-6 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center">
                  <Key className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Chưa có hành động nào được cấu hình</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Nhấn "Thêm hành động" để thiết lập mã quyền cho tính năng này.
                  </p>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {feature.actions.map((act) => (
                    <div key={act.id} className="p-3.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/60 transition flex items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                            {act.actionCode}
                          </span>
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{act.actionName}</span>
                          {act.isDefault && <StatusBadge status="info" label="Mặc định" size="sm" />}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="text-slate-400">Ánh xạ quyền:</span>
                          <span className="font-mono font-semibold text-blue-700 dark:text-sky-300 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded border border-blue-200/80 dark:border-blue-800/80">
                            {act.permissionCode}
                          </span>
                          {act.permissionId && (
                            <span className="inline-flex items-center text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                              <CheckCircle2 className="w-2.5 h-2.5 mr-0.5" />
                              Catalog ID
                            </span>
                          )}
                        </div>
                        {act.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{act.description}</p>}
                      </div>

                      <Can permission="system.feature.manage">
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAction(act);
                              setActionDrawerOpen(true);
                            }}
                            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            title="Chỉnh sửa hành động"
                            aria-label={`Chỉnh sửa ${act.actionCode}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingAction(act)}
                            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                            title="Gỡ bỏ hành động"
                            aria-label={`Gỡ bỏ ${act.actionCode}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </Can>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Audit info */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                Ngày tạo: {feature.createdAtUtc ? formatUtcDateOnly(feature.createdAtUtc) : 'N/A'}
              </span>
              <span>
                Cập nhật lần cuối: {feature.updatedAtUtc ? formatUtcDateOnly(feature.updatedAtUtc) : 'N/A'}
              </span>
            </div>
          </div>
        )}
      </SideDrawer>

      <ActionMappingDrawer
        isOpen={actionDrawerOpen}
        onClose={() => {
          setActionDrawerOpen(false);
          setEditingAction(null);
        }}
        featureId={featureId}
        actionMapping={editingAction}
      />

      <ConfirmDialog
        isOpen={!!deletingAction}
        onClose={() => setDeletingAction(null)}
        onConfirm={handleDeleteActionConfirm}
        title="Gỡ bỏ Hành động & Mã quyền"
        message={`Bạn có chắc chắn muốn xóa hành động "${deletingAction?.actionCode} - ${deletingAction?.actionName}" khỏi tính năng này không?`}
        confirmLabel="Xóa hành động"
        variant="danger"
        isLoading={removeActionMutation.isPending}
      />
    </>
  );
};
