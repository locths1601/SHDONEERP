-- =============================================================================
-- Migration: 20261104_0023_SeedPiiViewPermission.sql
-- Purpose : Bổ sung quyền `party.pii.view` vào Identity_Permissions.
--
-- BỐI CẢNH:
--   `party.pii.view` được THAM CHIẾU trong 6 stored procedure:
--     - 5 SP của Student Directory (migration 20261104_0020):
--       sp_Student_Directory_GetPagedList, _GetByPartyId, _Lookup,
--       _GetDocuments, _GetBatchLookup
--     - 1 SP của AdmissionVisa (migration 20261029_0015):
--       sp_Admission_StudentApplication_GetPagedList (nhánh @HasPiiAccess)
--
--   Nhưng quyền này CHƯA BAO GIỜ được seed vào Identity_Permissions.
--   Hệ quả: nhánh "user được cấp quyền xem PII" là DEAD CODE — không user ngoài
--   nhóm ADMINISTRATORS có thể được cấp quyền này, vì không tồn tại PermissionId
--   để gán vào Identity_UserGroupPermissions. Chỉ ADMINISTRATORS (được nhận diện
--   qua Code) mới xem được PII thô; mọi user khác đều bị mask SĐT/email.
--
-- ĐỊNH DẠNG MÃ QUYỀN (Rule 40 - canonical `{module}.{resource}.{action}`):
--   module = party, resource = pii, action = view  =>  `party.pii.view`
--
-- SAFETY:
--   - Idempotent (MERGE theo Code) - chạy lại an toàn.
--   - KHÔNG cấp quyền này cho bất kỳ nhóm nào ngoài ADMINISTRATORS.
--     Việc cấp cho nhóm nghiệp vụ (ví dụ "Cán bộ tuyển sinh") là quyết định của PO
--     và phải làm thủ công qua màn hình phân quyền, không tự động trong migration.
--   - ADMINISTRATORS vốn đã được bypass PII qua nhánh Code = 'ADMINISTRATORS'
--     trong từng SP, nên việc cấp thêm ở đây không làm thay đổi hành vi,
--     chỉ hoàn thiện danh mục quyền cho registry.
-- =============================================================================

PRINT '--- Migration 20261104_0023: Seed party.pii.view ---';
GO

DECLARE @PiiPermissions TABLE (
    [Code] NVARCHAR(100),
    [Name] NVARCHAR(150),
    [Module] NVARCHAR(50),
    [Description] NVARCHAR(250)
);

INSERT INTO @PiiPermissions ([Code], [Name], [Module], [Description]) VALUES
('party.pii.view', N'Xem thông tin PII của hồ sơ', 'PARTY360',
 N'Cho phép xem SĐT/email gốc (không bị mask) của hồ sơ học viên & hồ sơ hồ sơ nhập học');

MERGE [dbo].[Identity_Permissions] AS target
USING @PiiPermissions AS src
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN
    UPDATE SET
        target.[Name] = src.[Name],
        target.[Module] = src.[Module],
        target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

-- Cấp cho nhóm ADMINISTRATORS — tra cứu theo Code, KHÔNG hardcode Id.
DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';

IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] = 'party.pii.view'
      AND NOT EXISTS (
        SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
        WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
    );
END;
GO

PRINT '--- Migration 20261104_0023 hoàn tất ---';
GO
