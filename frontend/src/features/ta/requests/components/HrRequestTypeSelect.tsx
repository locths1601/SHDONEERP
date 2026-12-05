import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CustomSelect } from '@/components/common';
import { useAuthStore } from '@/stores/authStore';
import { HR_REQUEST_PATHS, HR_REQUEST_VIEW_PERMISSIONS, LISTED_REQUEST_TYPES, REQUEST_TYPE_LABELS } from '../constants';
import type { TaListedRequestType } from '../types';

/**
 * Ô chọn LOẠI ĐƠN trên thanh công cụ của các màn đơn từ cho HR: chuyển giữa danh sách đơn nghỉ và đơn công tác. Mỗi loại
 * đơn là một màn có quyền xem riêng, nên chỉ hiện loại mà người dùng có quyền; chỉ có một loại thì không hiện ô chọn.
 */
export const HrRequestTypeSelect: React.FC<{ current: TaListedRequestType }> = ({ current }) => {
  const navigate = useNavigate();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const allowed = LISTED_REQUEST_TYPES.filter((type) => type === current || hasPermission(HR_REQUEST_VIEW_PERMISSIONS[type]));
  if (allowed.length < 2) return null;

  return (
    <div className="w-36 shrink-0 xl:w-40">
      <CustomSelect
        options={allowed.map((type) => ({ value: type, label: REQUEST_TYPE_LABELS[type] }))}
        value={current}
        onChange={(next) => {
          const type = allowed.find((t) => t === next);
          if (type && type !== current) navigate(HR_REQUEST_PATHS[type]);
        }}
        isClearable={false}
        size="sm"
        ariaLabel="Loại đơn"
        title="Chuyển sang danh sách loại đơn khác"
      />
    </div>
  );
};
