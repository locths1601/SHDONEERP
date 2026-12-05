import { describe, expect, it } from 'vitest';
import { auditActionLabel, auditEntityLabel, auditFieldLabels } from '../auditLabels';

/** UI-AUDIT 05/12/2026 #2: nhật ký hồ sơ không hiện tên kỹ thuật tiếng Anh. */
describe('auditLabels', () => {
  it('dịch thao tác và đối tượng sang tiếng Việt', () => {
    expect(auditActionLabel('Update')).toBe('Cập nhật');
    expect(auditActionLabel('Insert')).toBe('Tạo mới');
    expect(auditEntityLabel('StudentAddress')).toBe('Địa chỉ');
    expect(auditEntityLabel('StudentProfile')).toBe('Hồ sơ học viên');
  });

  it('bỏ cột kỹ thuật, gộp nhãn trùng và ẩn cột chưa có nhãn', () => {
    expect(
      auditFieldLabels(
        'UpdatedAtUtc,DossierMilestoneChangedAtUtc,DossierMilestoneItemId,WardUnitVersionId,WardUnitId,SalesOwnerUserId,SalesOwnerEmployeeId,SomeNewColumn,IsDeleted',
      ),
    ).toEqual(['Mốc hồ sơ', 'Phường/xã', 'Nhân viên tư vấn']);
  });

  it('chỉ có cột kỹ thuật thì trả mảng rỗng', () => {
    expect(auditFieldLabels('UpdatedAtUtc, RowVersion')).toEqual([]);
    expect(auditFieldLabels(undefined)).toEqual([]);
  });
});
