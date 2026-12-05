import { useMemo } from 'react';
import { toast } from 'sonner';
import { CustomSelect, type SelectOption } from '@/components/common';
import { useGeographyUnits } from '../../system-geography/hooks/useGeography';

const PROVINCE_UNIT_TYPE = 'PROV';

interface StudentGeographySelectProps {
  provinceUnitId?: string | null;
  wardUnitId?: string | null;
  onProvinceChange: (provinceUnitId: string | null) => void;
  onWardChange: (wardUnitId: string | null) => void;
  disabled?: boolean;
  provinceError?: string;
  wardError?: string;
  required?: boolean;
  modal?: boolean;
}

/**
 * Select địa lý dây chuyền: Tỉnh/TP (unit type `PROV`) -> Xã/Phường (unit con của tỉnh).
 *
 * Nguồn dữ liệu: `GET /api/v1/system/geography/units` (Stored Procedure phía backend).
 * - Tỉnh: lọc `unitTypeCode=PROV`.
 * - Xã: lọc `parentUnitId = <provinceUnitId>` (BR05: xã phải thuộc tỉnh đã chọn).
 */
export const StudentGeographySelect: React.FC<StudentGeographySelectProps> = ({
  provinceUnitId,
  wardUnitId,
  onProvinceChange,
  onWardChange,
  disabled,
  provinceError,
  wardError,
  required,
  modal,
}) => {
  const provincesQuery = useGeographyUnits({
    unitTypeCode: PROVINCE_UNIT_TYPE,
    isActive: true,
    page: 1,
    pageSize: 200,
    sortBy: 'Name',
    sortOrder: 'ASC',
  });

  const wardsQuery = useGeographyUnits(
    {
      parentUnitId: provinceUnitId ?? undefined,
      isActive: true,
      page: 1,
      pageSize: 500,
      sortBy: 'Name',
      sortOrder: 'ASC',
    },
    { enabled: Boolean(provinceUnitId) }
  );

  const provinceOptions: SelectOption[] = useMemo(
    () =>
      (provincesQuery.data?.items ?? []).map((unit) => ({
        value: unit.id,
        label: unit.name,
        sublabel: unit.code,
      })),
    [provincesQuery.data]
  );

  const wardOptions: SelectOption[] = useMemo(
    () =>
      (wardsQuery.data?.items ?? []).map((unit) => ({
        value: unit.id,
        label: unit.name,
        sublabel: unit.code,
      })),
    [wardsQuery.data]
  );

  const wardEmptyHelper = useMemo(() => {
    if (provinceUnitId && !wardsQuery.isLoading && wardOptions.length === 0) {
      return 'Tỉnh này hiện chưa có dữ liệu danh sách xã/phường trong hệ thống địa lý.';
    }
    return undefined;
  }, [provinceUnitId, wardsQuery.isLoading, wardOptions.length]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
      <CustomSelect
        label="Tỉnh / Thành phố"
        options={provinceOptions}
        value={provinceUnitId ?? null}
        onChange={(next) => {
          const hadPreviousWard = Boolean(wardUnitId);
          onProvinceChange(next || null);
          // BR05: xã cũ thuộc tỉnh cũ -> bắt buộc xóa xã khi đổi tỉnh.
          onWardChange(null);
          if (hadPreviousWard && next && next !== provinceUnitId) {
            toast.info('Tỉnh/thành phố đã thay đổi. Vui lòng chọn lại xã/phường tương ứng.');
          }
        }}
        placeholder={provincesQuery.isLoading ? 'Đang tải tỉnh/TP...' : 'Chọn tỉnh / thành phố'}
        disabled={disabled || provincesQuery.isLoading}
        searchable
        isClearable
        error={provinceError}
        required={required}
        modal={modal}
      />

      <CustomSelect
        label="Xã / Phường"
        options={wardOptions}
        value={wardUnitId ?? null}
        onChange={(next) => onWardChange(next || null)}
        placeholder={
          !provinceUnitId
            ? 'Chọn tỉnh trước'
            : wardsQuery.isLoading
              ? 'Đang tải xã/phường...'
              : wardOptions.length === 0
                ? 'Không có xã/phường'
                : 'Chọn xã / phường'
        }
        disabled={disabled || !provinceUnitId || wardsQuery.isLoading}
        searchable
        isClearable
        error={wardError}
        helperText={wardEmptyHelper}
        modal={modal}
      />
    </div>
  );
};
