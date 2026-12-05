import React, { useState } from 'react';
import {
  User,
  Phone,
  Building2,
  Award,
  Sparkles,
  AlertTriangle,
  Copy,
  History,
  Pencil,
  Users,
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  Wallet,
  X,
  ChevronRight,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { SideDrawer, DrawerScaleToggle } from '@/components/common/SideDrawer';
import { Tabs } from '@/components/common/Tabs';
import { Button } from '@/components/common/Button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { formatDateOnly, formatUtcDateOnly } from '../../../lib/utils';
import { useStudentQuickView360 } from '../hooks/useStudentDirectory';
import { studentDirectoryService } from '../services/studentDirectoryService';
import { StudentChecklistPanel } from '../../studentChecklist/components/StudentChecklistPanel';
import { StudentFinanceTab } from '../../studentFinance/components/StudentFinanceTab';
import { cn } from '@/lib/utils';
import { auditActionLabel, auditEntityLabel, auditFieldLabels } from '../auditLabels';
import {
  getApplicationStatusMeta,
  ID_TYPE_LABELS,
  PARTY_ROLE_LABELS,
} from '@/features/studentWorkspace/utils/dossierInsights';

/** Rule 25 §6: ô trống hiện "—" mờ thay vì lặp "Chưa cập nhật" ở mọi ô (giữ nghĩa trong tooltip + sr-only). */
const NOT_SET = (
  <span className="text-slate-400 dark:text-slate-500 font-normal" title="Chưa cập nhật">
    —<span className="sr-only">Chưa cập nhật</span>
  </span>
);

interface StudentQuickViewDrawerProps {
  partyId: string | null;
  isOpen: boolean;
  canManage?: boolean;
  onClose: () => void;
  onEdit: (partyId: string) => void;
}

export const StudentQuickViewDrawer: React.FC<StudentQuickViewDrawerProps> = ({
  partyId,
  isOpen,
  canManage,
  onClose,
  onEdit,
}) => {
  const [activeTab, setActiveTab] = useState('overview');

  const { data: quickView, isLoading, isError } = useStudentQuickView360(partyId);
  const profile = quickView?.profile;
  const duplicateMatches = quickView?.duplicateMatches ?? [];
  const dataAnomalies = quickView?.dataAnomalies ?? [];
  const partyRoles = quickView?.partyRoles ?? [];
  const identifications = quickView?.identifications ?? [];
  const applications = quickView?.applications ?? [];
  const auditTimeline = quickView?.auditTimeline ?? [];
  const completenessCriteria = quickView?.completenessCriteria ?? [];
  const completenessScore = quickView?.completenessScore ?? 0;
  const statusUpper = (profile?.status || '').toUpperCase();
  const avatarUrl =
    profile && (profile.avatarUrl || profile.avatarDocumentId)
      ? studentDirectoryService.getAvatarUrl(profile.partyId)
      : undefined;

  const tabs = [
    { id: 'overview', label: 'Tổng quan', icon: <User className="w-3.5 h-3.5" /> },
    { id: 'checklist', label: 'Checklist', icon: <ClipboardCheck className="w-3.5 h-3.5 text-sky-600" /> },
    { id: 'finance', label: 'Tài chính', icon: <Wallet className="w-3.5 h-3.5 text-emerald-600" /> },
    {
      id: 'quality',
      label: 'Chất lượng',
      icon: <Sparkles className="w-3.5 h-3.5 text-purple-500" />,
      count: duplicateMatches.length || undefined,
    },
    {
      id: 'relations',
      label: 'Liên kết',
      icon: <Users className="w-3.5 h-3.5" />,
    },
    {
      id: 'history',
      label: 'Lịch sử',
      icon: <History className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      customHeader={
        profile ? (
          <div className="flex items-start gap-3 px-3 py-2.5 sm:p-4 short:py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <UserAvatar
              name={profile.fullName || profile.code}
              src={avatarUrl}
              size="md"
              className="w-10 h-10 sm:w-11 sm:h-11 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate max-w-full">
                  {profile.fullName}
                </h2>
                <span className="font-mono text-[11px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {profile.code}
                </span>
                <StatusBadge
                  status={statusUpper === 'ACTIVE' ? 'success' : statusUpper === 'DRAFT' ? 'warning' : 'danger'}
                  label={statusUpper === 'ACTIVE' ? 'Hoạt động' : statusUpper === 'DRAFT' ? 'Bản nháp' : 'Ngừng hoạt động'}
                  size="sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-1">
                {profile.dateOfBirth && (
                  <span className="whitespace-nowrap">
                    {formatDateOnly(profile.dateOfBirth)}
                    {quickView?.age != null && ` (${quickView.age} tuổi)`}
                  </span>
                )}
                {profile.gender && (
                  <span className="whitespace-nowrap">• {profile.gender.toUpperCase() === 'MALE' ? 'Nam' : profile.gender.toUpperCase() === 'FEMALE' ? 'Nữ' : 'Khác'}</span>
                )}
                {/* Tab Chất lượng đã có thẻ điểm chi tiết: không nhắc lại điểm ở tiêu đề (Rule 25 §6). */}
                {activeTab !== 'quality' && (
                  <span className="whitespace-nowrap">• Đầy đủ dữ liệu: <strong>{completenessScore}/100đ</strong></span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <DrawerScaleToggle className="mr-1" />
              {canManage && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onEdit(profile.partyId)}
                  icon={<Pencil className="w-3.5 h-3.5" />}
                  title="Chỉnh sửa hồ sơ"
                  aria-label="Chỉnh sửa hồ sơ"
                >
                  <span className="hidden sm:inline">Chỉnh sửa hồ sơ</span>
                </Button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-[26px] h-[26px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors"
                aria-label="Đóng"
                title="Đóng (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null
      }
    >
      {isLoading ? (
        <div className="p-6 space-y-4 animate-pulse">
          <div className="h-6 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-32 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
          <div className="h-48 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
        </div>
      ) : isError || !quickView || !profile ? (
        <div className="p-6 text-center text-rose-600 dark:text-rose-400">
          Không tải được thông tin học viên. Vui lòng thử lại.
        </div>
      ) : (
        <div className="space-y-4 -mt-2">
          {/* Sub Header Tabs (thân drawer đã có padding — không cộng thêm để tránh khoảng trống) */}
          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} size="sm" />

          {/* TAB 1: TỔNG QUAN */}
          {activeTab === 'overview' && (
            <div className="space-y-4 text-xs">
              {/* Box 1: Thông tin liên hệ & địa chỉ */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-sky-600" />
                  Thông tin liên hệ & Cư trú
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Số điện thoại chính
                    </span>
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                      {profile.primaryPhone || NOT_SET}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Email liên hệ
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {profile.primaryEmail || NOT_SET}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Tỉnh/Thành thường trú
                    </span>
                    <span className="text-slate-800 dark:text-slate-200">
                      {profile.permanentAddress?.provinceName || NOT_SET}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Địa chỉ chi tiết thường trú
                    </span>
                    <span className="text-slate-800 dark:text-slate-200">
                      {[profile.permanentAddress?.detail, profile.permanentAddress?.wardName].filter(Boolean).join(', ') || NOT_SET}
                    </span>
                  </div>
                </div>
              </div>

              {/* Box 2: Học vấn & Nguyện vọng */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-500" />
                  Học vấn & Trường học
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Trình độ văn hóa
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {profile.educationLevelName || NOT_SET}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Trường đã / đang học
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {profile.schoolName || NOT_SET}
                    </span>
                  </div>
                </div>
              </div>

              {/* Box: Kế hoạch du học, hộ chiếu, visa (Excel SHD › DS học viên) */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider">
                  Kế hoạch du học · Hộ chiếu · Visa
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    ['Trường du học', profile.targetSchoolName],
                    ['Kỳ nhập học', profile.intakeTermName],
                    ['Ngày nhập học', profile.enrollmentDate ? formatDateOnly(profile.enrollmentDate) : null],
                    ['Số hộ chiếu', profile.passportNumber],
                    ['Hộ chiếu hết hạn', profile.passportExpiryDate ? formatDateOnly(profile.passportExpiryDate) : null],
                    ['Số buổi nghỉ cấp 3', profile.highSchoolAbsentDays != null ? `${profile.highSchoolAbsentDays}${profile.highSchoolAbsentDays > 5 ? ' (cần giải trình)' : ''}` : null],
                    ['Kết quả visa', profile.visaResult ? ({ Pending: 'Chờ kết quả', Granted: 'Có visa', Refused: 'Bị từ chối', Supplement: 'Bổ sung hồ sơ' } as Record<string, string>)[profile.visaResult] ?? profile.visaResult : null],
                    ['Ngày có kết quả visa', profile.visaResultDate ? formatDateOnly(profile.visaResultDate) : null],
                    ['Ngày bay', profile.departureDate ? formatDateOnly(profile.departureDate) : null],
                  ].map(([label, value]) => (
                    <div key={label as string}>
                      <span className="text-slate-500 dark:text-slate-400 block text-[11px]">{label}</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{value || NOT_SET}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Box 3: Phạm vi quản trị & Phân công nhân sự */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                  Tổ chức & Phân công nhân sự
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Pháp nhân quản lý
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {profile.legalEntityName || 'Chưa phân bổ'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Cơ sở đào tạo
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {profile.branchName || 'Chưa phân bổ'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Nhân viên Sales phụ trách
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {profile.salesOwnerFullName || (
                        <span className="text-amber-600 dark:text-amber-400 font-normal">
                          Chưa phân công
                        </span>
                      )}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      Cán bộ xử lý hồ sơ
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {profile.processingStaffFullName || 'Chưa phân công'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: CHECKLIST HỒ SƠ (tiến độ xử lý theo bộ checklist đã áp) */}
          {activeTab === 'checklist' && partyId && <StudentChecklistPanel partyId={partyId} canManage={canManage} />}
          {activeTab === 'finance' && partyId && <StudentFinanceTab partyId={partyId} canManage={canManage} />}

          {/* TAB 2: CHẤT LƯỢNG & TRÙNG LẶP */}
          {activeTab === 'quality' && (
            <div className="space-y-4 text-xs">
              {/* Score card */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Điểm chất lượng hồ sơ
                  </div>
                  <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {completenessScore}/100đ
                    <span className="text-xs font-normal text-slate-500 ml-2">
                      ({quickView.completenessLevel === 'Complete'
                        ? 'Đầy đủ'
                        : quickView.completenessLevel === 'NeedsAttention'
                        ? 'Cần bổ sung'
                        : 'Thiếu thông tin'})
                    </span>
                  </div>
                </div>

                <div className="w-36 h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${completenessScore}%` }}
                    className={`h-full ${
                      completenessScore >= 80
                        ? 'bg-emerald-500'
                        : completenessScore >= 50
                        ? 'bg-blue-500'
                        : 'bg-amber-500'
                    }`}
                  />
                </div>
              </div>

              {/* Anomaly banner if any */}
              {dataAnomalies.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-amber-900 dark:text-amber-200">
                      Cảnh báo dữ liệu bất thường
                    </div>
                    <div className="text-amber-800 dark:text-amber-300 text-[11px] mt-0.5">
                      {dataAnomalies.join('; ')}
                    </div>
                  </div>
                </div>
              )}

              {/* 7 Criteria Checklist */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider mb-2">
                  Bộ 7 tiêu chuẩn dữ liệu học viên
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {completenessCriteria.map((crit) => (
                    <div key={crit.key} className="py-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {crit.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        )}
                        <span
                          className="font-medium text-slate-800 dark:text-slate-200"
                          title={`Trọng số: ${crit.weight}đ`}
                        >
                          {crit.label}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {crit.completed ? (
                          <span className="sr-only">Đạt</span>
                        ) : (
                          <span className="italic text-rose-500">Chưa có</span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Duplicate Matches */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider flex items-center gap-1.5">
                    <Copy className="w-3.5 h-3.5 text-rose-500" />
                    Hồ sơ nghi vấn trùng lặp ({duplicateMatches.length})
                  </h3>
                </div>

                {duplicateMatches.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400 text-xs italic">
                    Không phát hiện hồ sơ trùng lặp với học viên này.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {duplicateMatches.map((dup) => (
                      <div
                        key={dup.partyId}
                        className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-rose-900 dark:text-rose-200">
                            {dup.fullName} ({dup.code})
                          </span>
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-300">
                            {dup.matchSeverity === 'Confirmed' ? 'Trùng xác nhận' : 'Nghi vấn trùng'}
                          </span>
                        </div>
                        <p className="text-[11px] text-rose-800 dark:text-rose-300">
                          <strong>Lý do:</strong> {dup.matchReason}
                        </p>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-3">
                          {dup.primaryPhone && <span>SĐT: {dup.primaryPhone}</span>}
                          {dup.primaryEmail && <span>Email: {dup.primaryEmail}</span>}
                          {dup.branchName && <span>Cơ sở: {dup.branchName}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PARTY 360 & HỒ SƠ */}
          {activeTab === 'relations' && (
            <div className="space-y-4 text-xs">
              {/* Roles */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider">
                  Vai trò của Party ({partyRoles.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {partyRoles.map((r) => (
                    <span
                      key={r.id}
                      className={cn(
                        'px-2 py-1 rounded-md text-xs font-medium border',
                        r.isActive
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      )}
                    >
                      {PARTY_ROLE_LABELS[r.roleType] ?? r.roleType}{r.legalEntityName ? ` — ${r.legalEntityName}` : ''}{r.isActive ? '' : ' (ngừng)'}
                    </span>
                  ))}
                </div>
              </div>

              {/* Identifications */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider">
                  Giấy tờ định danh cá nhân ({identifications.length})
                </h3>
                {identifications.length === 0 ? (
                  <p className="text-slate-400 italic">Chưa có giấy tờ định danh nào.</p>
                ) : (
                  <div className="space-y-1.5">
                    {identifications.map((id) => (
                      <div
                        key={id.id}
                        className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {ID_TYPE_LABELS[id.identificationType] ?? id.identificationType}:
                          </span>{' '}
                          <span className="font-mono">{id.identificationNumber}</span>
                        </div>
                        {id.issueDate && (
                          <span className="text-[11px] text-slate-400">
                            Cấp: {formatDateOnly(id.issueDate)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Applications */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider min-w-0 truncate">
                    Hồ sơ tuyển sinh liên kết ({applications.length})
                  </h3>
                  {/* Lối đi sang Hồ sơ 360 (tab Hồ sơ du học) — tránh ngõ cụt khi chưa có hồ sơ. */}
                  <Link
                    to={`/student-dossier/${partyId}?tab=applications`}
                    className="shrink-0 inline-flex items-center gap-0.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 rounded"
                  >
                    Mở trang hồ sơ
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
                {applications.length === 0 ? (
                  <p className="text-slate-400 italic">Chưa liên kết hồ sơ tuyển sinh nào.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {applications.map((app) => (
                      <li key={app.id}>
                        {/* Mở Hồ sơ 360 ở tab Hồ sơ tuyển sinh và tự mở chi tiết hồ sơ được chọn; Back quay lại đúng QuickView. */}
                        <Link
                          to={`/student-dossier/${partyId}?tab=applications&app=${encodeURIComponent(app.id)}`}
                          title={`Mở hồ sơ tuyển sinh ${app.applicationCode} trong Hồ sơ 360`}
                          className="group/app p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 hover:border-sky-300 hover:bg-sky-50/60 dark:hover:border-sky-800 dark:hover:bg-sky-950/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 transition-colors"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-semibold text-sky-600 dark:text-sky-400 group-hover/app:underline">
                              {app.applicationCode}
                            </span>
                            <span className="text-slate-400 ml-2">
                              {formatUtcDateOnly(app.createdAtUtc)}
                            </span>
                          </div>
                          <span className="flex items-center gap-1 shrink-0">
                            <StatusBadge status={app.status} label={getApplicationStatusMeta(app.status).label} size="sm" />
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover/app:text-sky-500" aria-hidden="true" />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: LỊCH SỬ HOẠT ĐỘNG */}
          {activeTab === 'history' && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-3 text-xs">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-xs uppercase tracking-wider">
                Nhật ký kiểm toán hệ thống
              </h3>

              {auditTimeline.length === 0 ? (
                <p className="text-slate-400 italic">Chưa có lịch sử thay đổi.</p>
              ) : (
                <div className="space-y-3 relative pl-4 border-l-2 border-slate-200 dark:border-slate-800 ml-2">
                  {auditTimeline.map((item) => {
                    const fields = item.action === 'Update' ? auditFieldLabels(item.affectedColumns) : [];
                    return (
                    <div key={item.id} className="relative">
                      <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-sky-500 border-2 border-white dark:border-slate-900" />
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {auditActionLabel(item.action)} {auditEntityLabel(item.entityName).toLowerCase()}
                      </div>
                      {fields.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words [overflow-wrap:anywhere]">
                          {fields.join(', ')}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatUtcDateOnly(item.createdAtUtc)} • thực hiện bởi{' '}
                        <strong>{item.userName || 'Hệ thống'}</strong>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </SideDrawer>
  );
};
