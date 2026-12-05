import React, { useEffect, useState } from 'react';
import { Button, SideDrawer, Input, Textarea, CustomSelect, Switch } from '@/components/common';
import { Shield } from 'lucide-react';
import { UserGroup, ScopeType, CreateUserGroupRequest, UpdateUserGroupRequest } from '../types/userGroup';
import { useCreateUserGroup, useUpdateUserGroup } from '../hooks/useUserGroups';

interface UserGroupFormDrawerProps {
  isOpen: boolean;
  initialData?: UserGroup | null;
  onClose: () => void;
}

const SCOPE_OPTIONS = [
  { value: 'Global', label: 'Toàn cầu (Global)', sublabel: 'Toàn bộ tập đoàn / hệ thống' },
  { value: 'LegalEntity', label: 'Pháp nhân (Legal Entity)', sublabel: 'Giới hạn theo công ty pháp nhân' },
  { value: 'BusinessUnit', label: 'Khối Đào tạo / BU', sublabel: 'Giới hạn theo khối / ngành đào tạo' },
  { value: 'Branch', label: 'Cơ sở / Campus', sublabel: 'Giới hạn theo chi nhánh / cơ sở đào tạo' },
];

export const UserGroupFormDrawer: React.FC<UserGroupFormDrawerProps> = ({
  isOpen,
  initialData,
  onClose,
}) => {
  const isEditing = Boolean(initialData);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scopeType, setScopeType] = useState<ScopeType>('Global');
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const createMutation = useCreateUserGroup();
  const updateMutation = useUpdateUserGroup();

  useEffect(() => {
    if (initialData) {
      setCode(initialData.code);
      setName(initialData.name);
      setDescription(initialData.description || '');
      setScopeType(initialData.scopeType);
      setIsActive(initialData.isActive);
    } else {
      setCode('');
      setName('');
      setDescription('');
      setScopeType('Global');
      setIsActive(true);
    }
    setErrors({});
  }, [initialData, isOpen]);

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!isEditing && !code.trim()) {
      newErrors.code = 'Mã nhóm không được để trống';
    } else if (!isEditing && !/^[A-Z0-9_]{3,30}$/.test(code.trim().toUpperCase())) {
      newErrors.code = 'Mã nhóm từ 3-30 ký tự (chữ in hoa, số và gạch dưới)';
    }

    if (!name.trim()) {
      newErrors.name = 'Tên nhóm không được để trống';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    if (isEditing && initialData) {
      const updateReq: UpdateUserGroupRequest = {
        name: name.trim(),
        description: description.trim() || undefined,
        isActive,
        rowVersionBase64: initialData.rowVersionBase64 || '',
      };
      await updateMutation.mutateAsync({ id: initialData.id, request: updateReq });
      onClose();
    } else {
      const createReq: CreateUserGroupRequest = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim() || undefined,
        scopeType,
        isActive,
      };
      await createMutation.mutateAsync(createReq);
      onClose();
    }
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Chỉnh sửa nhóm người dùng' : 'Tạo mới nhóm người dùng'}
      subtitle={
        isEditing
          ? `Cập nhật thông tin nhóm: ${initialData?.code}`
          : 'Định nghĩa nhóm người dùng và phạm vi dữ liệu cấp quyền (GBAC Enterprise)'
      }
      icon={<Shield className="w-4 h-4" />}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Hủy bỏ
          </Button>
          <Button variant="primary" onClick={handleSubmit} isLoading={isSubmitting}>
            {isEditing ? 'Lưu thay đổi' : 'Tạo nhóm người dùng'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Mã nhóm */}
        <Input
          label="Mã nhóm"
          required={!isEditing}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          disabled={isEditing}
          placeholder="VD: ACADEMIC_COORDINATOR, ADMISSION_TEAM"
          error={errors.code}
          helperText={
            !isEditing
              ? 'Mã định danh duy nhất trong hệ thống, không thể đổi sau khi tạo.'
              : undefined
          }
        />

        {/* Tên nhóm */}
        <Input
          label="Tên nhóm quyền"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="VD: Điều phối Học vụ Đào tạo, Ban Tuyển sinh"
          error={errors.name}
        />

        {/* Scope Type */}
        <div>
          <CustomSelect
            label="Phạm vi áp dụng dữ liệu (Data Scope)"
            required
            disabled={isEditing}
            value={scopeType}
            onChange={(val) => val && setScopeType(val as ScopeType)}
            options={SCOPE_OPTIONS}
            placeholder="Chọn phạm vi dữ liệu..."
          />
          <p className="text-[11px] text-slate-500 mt-1">
            {scopeType === 'Global' &&
              'Nhóm có thể được cấp quyền quản trị xuyên suốt mọi pháp nhân và đơn vị.'}
            {scopeType === 'LegalEntity' &&
              'Khi thêm thành viên vào nhóm, bạn sẽ chọn pháp nhân cụ thể mà thành viên được phép truy cập.'}
            {scopeType === 'BusinessUnit' &&
              'Khi thêm thành viên, bạn sẽ chọn khối đào tạo (BU) trực thuộc pháp nhân.'}
            {scopeType === 'Branch' &&
              'Khi thêm thành viên, bạn sẽ phân bổ chính xác cơ sở / campus trực thuộc đơn vị.'}
          </p>
        </div>

        {/* Mô tả */}
        <Textarea
          label="Mô tả trách nhiệm & chức năng"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Mô tả mục đích nhóm, phân công nhiệm vụ và phạm vi nghiệp vụ..."
        />

        {/* Kích hoạt */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <label className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Kích hoạt hoạt động của nhóm
            </label>
            <p className="text-[11px] text-slate-500">
              Khi bị vô hiệu hóa, mọi thành viên trong nhóm sẽ mất hiệu lực các quyền gắn với nhóm này.
            </p>
          </div>
          <Switch checked={isActive} onCheckedChange={setIsActive} />
        </div>
      </form>
    </SideDrawer>
  );
};

export default UserGroupFormDrawer;
