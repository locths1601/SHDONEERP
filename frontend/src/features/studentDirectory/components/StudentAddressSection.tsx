import React from 'react';
import { Home, MapPin, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/common';
import { FORM_SECTION } from '@/lib/controlSize';
import { StudentGeographySelect } from './StudentGeographySelect';
import { useStudentProfileForm } from './StudentProfileForm';

/**
 * Section "Địa chỉ thường trú & Tạm trú" (thuộc tab Địa chỉ & Liên hệ).
 */
export const StudentAddressSection: React.FC = () => {
  const { register, errors, watch, setValue } = useStudentProfileForm();

  const permanentProvince = watch('permanentAddress.provinceUnitId') || '';
  const permanentWard = watch('permanentAddress.wardUnitId') || '';
  const permanentDetail = watch('permanentAddress.detail') || '';

  const tempProvince = watch('temporaryAddress.provinceUnitId') || '';
  const tempWard = watch('temporaryAddress.wardUnitId') || '';
  const tempDetail = watch('temporaryAddress.detail') || '';

  const isSameAddress =
    Boolean(permanentProvince) &&
    tempProvince === permanentProvince &&
    tempWard === permanentWard &&
    tempDetail === permanentDetail;

  const copyPermanentToTemporary = (checked: boolean) => {
    if (checked) {
      if (!permanentProvince) {
        toast.warning('Vui lòng chọn Tỉnh/Thành phố thường trú trước khi sao chép.');
        return;
      }
      setValue('temporaryAddress.provinceUnitId', permanentProvince, { shouldDirty: true });
      setValue('temporaryAddress.wardUnitId', permanentWard, { shouldDirty: true });
      setValue('temporaryAddress.detail', permanentDetail, { shouldDirty: true });
      toast.success('Đã sao chép địa chỉ thường trú sang tạm trú.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
      {/* Khối Địa chỉ thường trú */}
      <div className={FORM_SECTION}>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Home className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          <span>Địa chỉ thường trú (Hộ khẩu / CCCD)</span>
        </div>

        <StudentGeographySelect
          provinceUnitId={permanentProvince || null}
          wardUnitId={permanentWard || null}
          onProvinceChange={(value) =>
            setValue('permanentAddress.provinceUnitId', value || '', { shouldDirty: true })
          }
          onWardChange={(value) =>
            setValue('permanentAddress.wardUnitId', value || '', { shouldDirty: true })
          }
          provinceError={errors.permanentAddress?.provinceUnitId?.message}
          wardError={errors.permanentAddress?.wardUnitId?.message}
        />

        <Input
          label="Địa chỉ chi tiết (Thường trú)"
          placeholder="Số nhà, ngõ/ngách, tên đường/thôn xóm..."
          error={errors.permanentAddress?.detail?.message}
          {...register('permanentAddress.detail')}
        />
      </div>

      {/* Khối Địa chỉ tạm trú */}
      <div className={FORM_SECTION}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Địa chỉ tạm trú (Nơi ở hiện tại)</span>
          </div>

          <label
            htmlFor="copy-address"
            className={`inline-flex items-center gap-2 text-xs font-semibold px-2.5 py-1 rounded-md border transition-colors ${
              !permanentProvince
                ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                : 'cursor-pointer bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-sky-400 hover:text-blue-700 border-blue-200 dark:border-blue-900/60'
            }`}
            title={!permanentProvince ? 'Nhập địa chỉ thường trú trước để sao chép' : 'Sao chép địa chỉ thường trú sang tạm trú'}
          >
            <input
              id="copy-address"
              type="checkbox"
              disabled={!permanentProvince}
              className="h-3.5 w-3.5 rounded border-blue-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed"
              checked={isSameAddress}
              onChange={(event) => copyPermanentToTemporary(event.target.checked)}
            />
            <span className="flex items-center gap-1">
              <Copy className="w-3 h-3" />
              <span>Giống địa chỉ thường trú</span>
            </span>
          </label>
        </div>

        <StudentGeographySelect
          provinceUnitId={tempProvince || null}
          wardUnitId={tempWard || null}
          onProvinceChange={(value) =>
            setValue('temporaryAddress.provinceUnitId', value || '', { shouldDirty: true })
          }
          onWardChange={(value) =>
            setValue('temporaryAddress.wardUnitId', value || '', { shouldDirty: true })
          }
          provinceError={errors.temporaryAddress?.provinceUnitId?.message}
          wardError={errors.temporaryAddress?.wardUnitId?.message}
        />

        <Input
          label="Địa chỉ chi tiết (Tạm trú)"
          placeholder="Số nhà, ngõ/ngách, tên đường/thôn xóm..."
          error={errors.temporaryAddress?.detail?.message}
          {...register('temporaryAddress.detail')}
        />
      </div>
    </div>
  );
};
