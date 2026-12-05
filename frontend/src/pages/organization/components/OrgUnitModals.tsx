import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Edit2, MoveRight, Network } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  CustomSelect,
  DatePicker,
  Input,
  Modal,
  OrgUnitTreeSelect,
  Textarea,
} from '@/components/common';
import { MutationErrorBanner, isConflictError } from '@/components/common/QueryState';
import { businessUnitService } from '@/features/organization/services/businessUnitService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import { FIELD_HELP, FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import type {
  CreateOrgUnitRequest,
  MoveOrgUnitRequest,
  OrgUnitDetailItem,
  OrgUnitStatus,
  OrgUnitTreeItem,
  OrgUnitType,
  UpdateOrgUnitRequest,
} from '@/types/organization';

const ORG_TYPE_OPTIONS = [
  { value: 'Division', label: 'Khối chức năng (Division)' },
  { value: 'Department', label: 'Phòng ban (Department)' },
  { value: 'Section', label: 'Bộ phận (Section)' },
  { value: 'Team', label: 'Đội ngũ / Nhóm (Team)' },
  { value: 'Unit', label: 'Đơn vị cơ sở (Unit)' },
];

/* ========================================================================= */
/* MODAL: CREATE ORG UNIT                                                    */
/* ========================================================================= */
interface CreateOrgUnitModalProps {
  legalEntityId: string;
  parentUnit: OrgUnitTreeItem | null;
  onClose: () => void;
  onSubmit: (data: CreateOrgUnitRequest) => void;
  isSubmitting: boolean;
  error?: unknown;
}

export const CreateOrgUnitModal: React.FC<CreateOrgUnitModalProps> = ({
  legalEntityId,
  parentUnit,
  onClose,
  onSubmit,
  isSubmitting,
  error,
}) => {
  const hasBuPermission = useAuthStore((s) => s.hasPermission('org.business_unit.view'));

  const [parentOrgUnitId, setParentOrgUnitId] = useState<string>(parentUnit?.id || '');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [leaderName, setLeaderName] = useState('');
  const [orgUnitType, setOrgUnitType] = useState<OrgUnitType>(
    parentUnit
      ? parentUnit.orgUnitType === 'Division'
        ? 'Department'
        : parentUnit.orgUnitType === 'Department'
        ? 'Section'
        : 'Team'
      : 'Division'
  );
  const [businessUnitId, setBusinessUnitId] = useState<string>(parentUnit?.businessUnitId || '');
  const [effectiveFrom, setEffectiveFrom] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState<number>(100);

  const { data: buPaged } = useQuery({
    queryKey: ['business-units-for-org', legalEntityId],
    queryFn: () =>
      businessUnitService.getPaged({
        legalEntityId: legalEntityId || undefined,
        status: 'Active',
        pageSize: 100,
      }),
    enabled: Boolean(hasBuPermission && legalEntityId),
  });

  const buOptions = useMemo(
    () =>
      (buPaged?.items || []).map((bu) => ({
        value: bu.id,
        label: bu.name,
        sublabel: bu.code,
      })),
    [buPaged]
  );

  const isDirty = Boolean(
    code.trim() ||
      name.trim() ||
      shortName.trim() ||
      leaderName.trim() ||
      description.trim()
  );

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!code.trim() || !name.trim()) {
      toast.error('Vui lòng nhập đầy đủ mã và tên đơn vị');
      return;
    }

    onSubmit({
      legalEntityId,
      parentOrgUnitId: parentOrgUnitId || null,
      code: code.trim().toUpperCase(),
      name: name.trim(),
      shortName: shortName.trim() || null,
      leaderName: leaderName.trim() || null,
      orgUnitType,
      businessUnitId: businessUnitId || null,
      description: description.trim() || null,
      sortOrder,
      status: 'Active',
      effectiveFrom: effectiveFrom || null,
    });
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      isDirty={isDirty}
      title={
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          <span>
            {parentUnit
              ? `Thêm cấp dưới cho "${parentUnit.name}"`
              : 'Thêm mới Đơn vị tổ chức'}
          </span>
        </div>
      }
      description="Khởi tạo mắt xích cơ cấu tổ chức theo mô hình phân cấp động"
      size="lg"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button
            type="submit"
            form="create-org-unit-form"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
          >
            Tạo đơn vị
          </Button>
        </div>
      }
    >
      <form id="create-org-unit-form" onSubmit={handleSubmit} className="space-y-4">
        {Boolean(error) && <MutationErrorBanner error={error} />}

        <div>
          <OrgUnitTreeSelect
            label="Đơn vị cấp trên (Parent Unit)"
            legalEntityId={legalEntityId}
            value={parentOrgUnitId}
            onChange={(val: string) => setParentOrgUnitId(val)}
            placeholder="-- Cấp cao nhất (Gốc - Trực thuộc Pháp nhân) --"
            isClearable
          />
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Input
            label="Mã đơn vị"
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="VD: DEPT-SALES"
            className="font-mono"
          />

          <CustomSelect
            label="Loại hình đơn vị"
            required
            value={orgUnitType}
            onChange={(v) => setOrgUnitType(v as OrgUnitType)}
            options={ORG_TYPE_OPTIONS}
          />
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Input
            label="Tên đơn vị tổ chức"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Phòng Tuyển Sinh & Tư Vấn Du Học"
          />

          <Input
            label="Tên viết tắt"
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
            placeholder="VD: P.Tuyển Sinh"
          />
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Input
            label="Trưởng đơn vị / Người phụ trách"
            value={leaderName}
            onChange={(e) => setLeaderName(e.target.value)}
            placeholder="VD: Nguyễn Văn A"
          />

          {hasBuPermission ? (
            <CustomSelect
              label="Đơn vị kinh doanh (BU)"
              value={businessUnitId}
              onChange={(v) => setBusinessUnitId(v)}
              options={buOptions}
              placeholder="-- Không gắn BU --"
              isClearable
            />
          ) : (
            <DatePicker
              label="Ngày hiệu lực"
              value={effectiveFrom}
              onChange={(val) => setEffectiveFrom(val)}
            />
          )}
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          {hasBuPermission && (
            <DatePicker
              label="Ngày hiệu lực"
              value={effectiveFrom}
              onChange={(val) => setEffectiveFrom(val)}
            />
          )}
          <Input
            label="Thứ tự hiển thị"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(parseInt(e.target.value, 10) || 0)}
          />
        </div>

        <div>
          <Textarea
            label="Mô tả chức năng nhiệm vụ"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả phạm vi chức năng, nhiệm vụ chính của đơn vị..."
          />
        </div>
      </form>
    </Modal>
  );
};

/* ========================================================================= */
/* MODAL: EDIT ORG UNIT                                                      */
/* ========================================================================= */
interface EditOrgUnitModalProps {
  unit: OrgUnitDetailItem;
  onReloadUnit: (fresh: OrgUnitDetailItem) => void;
  onClose: () => void;
  onSubmit: (data: UpdateOrgUnitRequest) => void;
  isSubmitting: boolean;
  error?: unknown;
}

export const EditOrgUnitModal: React.FC<EditOrgUnitModalProps> = ({
  unit,
  onReloadUnit,
  onClose,
  onSubmit,
  isSubmitting,
  error,
}) => {
  const hasBuPermission = useAuthStore((s) => s.hasPermission('org.business_unit.view'));
  const [isReloading, setIsReloading] = useState(false);

  const [name, setName] = useState(unit.name);
  const [shortName, setShortName] = useState(unit.shortName || '');
  const [leaderName, setLeaderName] = useState(unit.leaderName || '');
  const [orgUnitType, setOrgUnitType] = useState<OrgUnitType>(unit.orgUnitType);
  const [businessUnitId, setBusinessUnitId] = useState<string>(unit.businessUnitId || '');
  const [description, setDescription] = useState(unit.description || '');
  const [sortOrder, setSortOrder] = useState<number>(unit.sortOrder);
  const [status, setStatus] = useState<OrgUnitStatus>(unit.status);

  const { data: buPaged } = useQuery({
    queryKey: ['business-units-for-org', unit.legalEntityId],
    queryFn: () =>
      businessUnitService.getPaged({
        legalEntityId: unit.legalEntityId,
        status: 'Active',
        pageSize: 100,
      }),
    enabled: Boolean(hasBuPermission && unit.legalEntityId),
  });

  const buOptions = useMemo(
    () =>
      (buPaged?.items || []).map((bu) => ({
        value: bu.id,
        label: bu.name,
        sublabel: bu.code,
      })),
    [buPaged]
  );

  const isDirty =
    name !== unit.name ||
    shortName !== (unit.shortName || '') ||
    leaderName !== (unit.leaderName || '') ||
    orgUnitType !== unit.orgUnitType ||
    businessUnitId !== (unit.businessUnitId || '') ||
    description !== (unit.description || '') ||
    sortOrder !== unit.sortOrder ||
    status !== unit.status;

  const handleReloadLatest = async () => {
    setIsReloading(true);
    try {
      const fresh = await orgUnitService.getById(unit.id);
      if (fresh) {
        onReloadUnit(fresh);
        setName(fresh.name);
        setShortName(fresh.shortName || '');
        setLeaderName(fresh.leaderName || '');
        setOrgUnitType(fresh.orgUnitType);
        setBusinessUnitId(fresh.businessUnitId || '');
        setDescription(fresh.description || '');
        setSortOrder(fresh.sortOrder);
        setStatus(fresh.status);
        toast.success('Đã tải dữ liệu mới nhất của đơn vị');
      }
    } catch {
      toast.error('Không tải lại được dữ liệu mới nhất');
    } finally {
      setIsReloading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Tên đơn vị không được để trống');
      return;
    }

    onSubmit({
      name: name.trim(),
      shortName: shortName.trim() || null,
      leaderName: leaderName.trim() || null,
      orgUnitType,
      businessUnitId: businessUnitId || null,
      description: description.trim() || null,
      sortOrder,
      status,
      rowVersionBase64: unit.rowVersionBase64 || '',
    });
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      isDirty={isDirty}
      title={
        <div className="flex items-center gap-2">
          <Edit2 className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          <span>Sửa Đơn vị: {unit.name}</span>
        </div>
      }
      description={`Mã đơn vị: ${unit.code} · Pháp nhân: ${unit.legalEntityName}`}
      size="lg"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button
            type="submit"
            form="edit-org-unit-form"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
          >
            Lưu thay đổi
          </Button>
        </div>
      }
    >
      <form id="edit-org-unit-form" onSubmit={handleSubmit} className="space-y-4">
        {Boolean(error) && (
          <MutationErrorBanner
            error={error}
            onReloadLatest={isConflictError(error) ? handleReloadLatest : undefined}
            isReloading={isReloading}
          />
        )}

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Input
            label="Tên đơn vị tổ chức"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <Input
            label="Tên viết tắt"
            value={shortName}
            onChange={(e) => setShortName(e.target.value)}
          />
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Input
            label="Trưởng đơn vị / Người phụ trách"
            value={leaderName}
            onChange={(e) => setLeaderName(e.target.value)}
            placeholder="VD: Nguyễn Văn A"
          />

          <CustomSelect
            label="Loại hình đơn vị"
            value={orgUnitType}
            onChange={(v) => setOrgUnitType(v as OrgUnitType)}
            options={ORG_TYPE_OPTIONS}
          />
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          {hasBuPermission && (
            <CustomSelect
              label="Đơn vị kinh doanh (BU)"
              value={businessUnitId}
              onChange={(v) => setBusinessUnitId(v)}
              options={buOptions}
              placeholder="-- Không gắn BU --"
              isClearable
            />
          )}

          <CustomSelect
            label="Trạng thái"
            value={status}
            onChange={(v) => setStatus(v as OrgUnitStatus)}
            options={[
              { value: 'Active', label: 'Hoạt động (Active)' },
              { value: 'Inactive', label: 'Ngừng hoạt động (Inactive)' },
            ]}
          />

          <Input
            label="Thứ tự hiển thị"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(parseInt(e.target.value, 10) || 0)}
          />
        </div>

        <Textarea
          label="Mô tả chức năng"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </form>
    </Modal>
  );
};

/* ========================================================================= */
/* MODAL: MOVE ORG UNIT (REPARENTING)                                        */
/* ========================================================================= */
interface MoveOrgUnitModalProps {
  unit: OrgUnitDetailItem;
  orgTree: OrgUnitTreeItem[];
  onReloadUnit: (fresh: OrgUnitDetailItem) => void;
  onClose: () => void;
  onSubmit: (data: MoveOrgUnitRequest) => void;
  isSubmitting: boolean;
  error?: unknown;
}

export const MoveOrgUnitModal: React.FC<MoveOrgUnitModalProps> = ({
  unit,
  orgTree,
  onReloadUnit,
  onClose,
  onSubmit,
  isSubmitting,
  error,
}) => {
  const [isReloading, setIsReloading] = useState(false);
  const [newParentOrgUnitId, setNewParentOrgUnitId] = useState<string>(
    unit.parentOrgUnitId || ''
  );
  const [effectiveFrom, setEffectiveFrom] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [changeReason, setChangeReason] = useState<string>('');

  const excludedIds = useMemo(() => {
    const ids: string[] = [unit.id];
    const findAndCollectChildren = (nodes: OrgUnitTreeItem[]) => {
      for (const node of nodes) {
        if (node.id === unit.id) {
          const collectDescendants = (n: OrgUnitTreeItem) => {
            if (n.children && n.children.length > 0) {
              for (const c of n.children) {
                ids.push(c.id);
                collectDescendants(c);
              }
            }
          };
          collectDescendants(node);
          return;
        }
        if (node.children && node.children.length > 0) {
          findAndCollectChildren(node.children);
        }
      }
    };
    findAndCollectChildren(orgTree);
    return ids;
  }, [orgTree, unit.id]);

  const isDirty =
    newParentOrgUnitId !== (unit.parentOrgUnitId || '') || Boolean(changeReason.trim());

  const handleReloadLatest = async () => {
    setIsReloading(true);
    try {
      const fresh = await orgUnitService.getById(unit.id);
      if (fresh) {
        onReloadUnit(fresh);
        setNewParentOrgUnitId(fresh.parentOrgUnitId || '');
        toast.success('Đã tải phiên bản mới nhất của đơn vị');
      }
    } catch {
      toast.error('Không tải lại được dữ liệu mới nhất');
    } finally {
      setIsReloading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeReason.trim()) {
      toast.error('Vui lòng ghi rõ lý do điều chuyển cấu trúc');
      return;
    }

    onSubmit({
      newParentOrgUnitId: newParentOrgUnitId || null,
      effectiveFrom: effectiveFrom || null,
      changeReason: changeReason.trim(),
      rowVersionBase64: unit.rowVersionBase64 || '',
    });
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      isDirty={isDirty}
      title={
        <div className="flex items-center gap-2">
          <MoveRight className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>Điều chuyển Đơn vị cấp trên</span>
        </div>
      }
      description={`Đơn vị: ${unit.name} (${unit.code})`}
      size="lg"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button
            type="submit"
            form="move-org-unit-form"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
          >
            Xác nhận điều chuyển
          </Button>
        </div>
      }
    >
      <form id="move-org-unit-form" onSubmit={handleSubmit} className="space-y-4">
        {Boolean(error) && (
          <MutationErrorBanner
            error={error}
            onReloadLatest={isConflictError(error) ? handleReloadLatest : undefined}
            isReloading={isReloading}
          />
        )}

        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-lg border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Kiểm soát an toàn phân cấp (ORG-BR-002):</span>
          </div>
          <p className="text-[11px] text-amber-800 dark:text-amber-300/90">
            Hệ thống tự động chặn mọi thao tác tạo vòng lặp cha-con và ghi nhận toàn bộ lịch sử
            thay đổi vào Audit Trail.
          </p>
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-3`}>
          <div className="sm:col-span-2">
            <label className={FIELD_LABEL}>Đơn vị cấp trên mới</label>
            <OrgUnitTreeSelect
              treeData={orgTree}
              value={newParentOrgUnitId || null}
              onChange={(val: string) => setNewParentOrgUnitId(val || '')}
              excludeIds={excludedIds}
              placeholder="-- Cấp cao nhất (Trực thuộc Pháp nhân) --"
              isClearable
            />
            <p className={FIELD_HELP}>
              Bỏ chọn nếu muốn đưa đơn vị này lên cấp cao nhất trực thuộc Pháp nhân.
            </p>
          </div>

          <DatePicker
            label="Ngày hiệu lực"
            value={effectiveFrom}
            onChange={(val) => setEffectiveFrom(val)}
          />
        </div>

        <Textarea
          label="Lý do điều chuyển / Căn cứ quyết định"
          required
          rows={3}
          value={changeReason}
          onChange={(e) => setChangeReason(e.target.value)}
          placeholder="VD: Căn cứ Quyết định số 15/QĐ-SHD về việc sáp nhập Bộ phận..."
        />
      </form>
    </Modal>
  );
};
