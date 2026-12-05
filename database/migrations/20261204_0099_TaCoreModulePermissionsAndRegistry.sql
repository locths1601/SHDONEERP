-- =========================================================================
-- MIGRATION: 20261204_0099_TaCoreModulePermissionsAndRegistry.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-0)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §6 (phân quyền), §8 (màn hình)
-- Mô tả:
--   1. Đăng ký module TA + phụ thuộc IDENTITY / ORGANIZATION / HRM.
--   2. Seed quyền ta.* (Direct GBAC) + cấp cho nhóm ADMINISTRATORS.
--   3. Đăng ký feature (menu "Chấm công & Nghỉ phép").
-- Phụ thuộc: 20261204_0098_TaCoreSchema.sql (chạy trước).
-- Safety: Idempotent (MERGE / NOT EXISTS), không NOLOCK, không dynamic SQL.
--         NOT_VERIFIED: chưa chạy trên DB dùng chung.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261204_0099: TA module, permissions, registry ---';
GO

-- =========================================================================
-- PHẦN 1: MODULE
-- =========================================================================
IF OBJECT_ID('dbo.System_Modules', 'U') IS NOT NULL
BEGIN
    MERGE [dbo].[System_Modules] AS target
    USING (SELECT
        CAST('E1000000-0000-0000-0000-000000000060' AS UNIQUEIDENTIFIER) AS [Id],
        'TA' AS [Code],
        N'Chấm công & Nghỉ phép' AS [Name],
        N'Ca, lịch làm việc, log chấm công, đơn nghỉ/công tác/OT/giải trình, tính công, kỳ công và khóa công' AS [Description],
        '1.0.0' AS [Version], 16 AS [OrderIndex], 'Clock' AS [Icon], 'Active' AS [Status]) AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[Version] = src.[Version],
                   target.[OrderIndex] = src.[OrderIndex], target.[Icon] = src.[Icon], target.[Status] = src.[Status]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
        VALUES (src.[Id], src.[Code], src.[Name], src.[Description], src.[Version], src.[OrderIndex], src.[Icon], src.[Status], 1, SYSUTCDATETIME());
END;
GO

IF OBJECT_ID('dbo.System_ModuleDependencies', 'U') IS NOT NULL
BEGIN
    DECLARE @Deps TABLE ([ModuleCode] NVARCHAR(50), [DependsOnCode] NVARCHAR(50));
    INSERT INTO @Deps VALUES ('TA', 'IDENTITY'), ('TA', 'ORGANIZATION'), ('TA', 'HRM');

    MERGE [dbo].[System_ModuleDependencies] AS target
    USING (
        SELECT m1.[Id] AS [ModuleId], m2.[Id] AS [DependsOnModuleId]
        FROM @Deps d
        JOIN [dbo].[System_Modules] m1 ON m1.[Code] = d.[ModuleCode]
        JOIN [dbo].[System_Modules] m2 ON m2.[Code] = d.[DependsOnCode]
    ) AS src
    ON (target.[ModuleId] = src.[ModuleId] AND target.[DependsOnModuleId] = src.[DependsOnModuleId])
    WHEN NOT MATCHED THEN
        INSERT ([ModuleId], [DependsOnModuleId], [DependencyType], [MinVersion], [CreatedAtUtc])
        VALUES (src.[ModuleId], src.[DependsOnModuleId], 'Required', '1.0.0', SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- PHẦN 2: QUYỀN ta.* (spec §6)
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('ta.setup.view',                N'Xem cấu hình chấm công',          'TA', N'Xem ca, period, mẫu ngày/tuần, quy tắc, bộ hệ số OT, loại nghỉ, cài đặt pháp nhân'),
    ('ta.setup.manage',              N'Quản lý cấu hình chấm công',      'TA', N'Tạo/sửa/xóa ca, mẫu lịch, quy tắc, bộ hệ số OT, loại nghỉ, cài đặt pháp nhân'),
    ('ta.schedule.view',             N'Xem lịch làm việc',               'TA', N'Xem gán lịch và lịch đã resolve của nhân viên'),
    ('ta.schedule.edit',             N'Sửa lịch làm việc',               'TA', N'Gán lịch tuần theo phạm vi, đổi ca theo ngày'),
    ('ta.schedule.import',           N'Import lịch làm việc',            'TA', N'Import đổi ca theo ngày từ Excel'),
    ('ta.log.view',                  N'Xem log chấm công',               'TA', N'Xem log chấm công, thiết bị, điểm chấm công'),
    ('ta.log.create',                N'Thêm log chấm công',              'TA', N'HR thêm log thủ công; quản lý thiết bị và điểm chấm công'),
    ('ta.log.import',                N'Import log chấm công',            'TA', N'Import file log từ máy chấm công'),
    ('ta.log.export',                N'Xuất log chấm công',              'TA', N'Xuất log chấm công ra Excel'),
    ('ta.log.delete',                N'Hủy log chấm công',               'TA', N'Hủy (void) log chấm công kèm lý do'),
    ('ta.leave_request.view',        N'Xem đơn nghỉ',                    'TA', N'Xem đơn nghỉ của nhân viên trong phạm vi'),
    ('ta.leave_request.create',      N'Tạo đơn nghỉ hộ',                 'TA', N'HR tạo đơn nghỉ thay nhân viên'),
    ('ta.leave_request.approve',     N'Duyệt đơn nghỉ thay',             'TA', N'HR duyệt/từ chối đơn nghỉ ngoài phân công workflow'),
    ('ta.mission_request.view',      N'Xem đơn công tác',                'TA', N'Xem đơn công tác của nhân viên trong phạm vi'),
    ('ta.mission_request.create',    N'Tạo đơn công tác hộ',             'TA', N'HR tạo đơn công tác thay nhân viên'),
    ('ta.mission_request.approve',   N'Duyệt đơn công tác thay',         'TA', N'HR duyệt/từ chối đơn công tác ngoài phân công workflow'),
    ('ta.ot_request.view',           N'Xem đơn OT',                      'TA', N'Xem đơn làm thêm giờ của nhân viên trong phạm vi'),
    ('ta.ot_request.create',         N'Tạo đơn OT hộ',                   'TA', N'HR tạo đơn làm thêm giờ thay nhân viên'),
    ('ta.ot_request.approve',        N'Duyệt đơn OT thay',               'TA', N'HR duyệt/từ chối đơn OT ngoài phân công workflow'),
    ('ta.late_early_request.view',   N'Xem đơn vào trễ/ra sớm',          'TA', N'Xem đơn đăng ký vào trễ/ra sớm trong phạm vi'),
    ('ta.late_early_request.create', N'Tạo đơn vào trễ/ra sớm hộ',       'TA', N'HR tạo đơn vào trễ/ra sớm thay nhân viên'),
    ('ta.late_early_request.approve',N'Duyệt đơn vào trễ/ra sớm thay',   'TA', N'HR duyệt/từ chối đơn vào trễ/ra sớm ngoài phân công workflow'),
    ('ta.explanation.view',          N'Xem đơn giải trình công',         'TA', N'Xem đơn giải trình quên chấm công trong phạm vi'),
    ('ta.explanation.create',        N'Tạo đơn giải trình hộ',           'TA', N'HR tạo đơn giải trình thay nhân viên'),
    ('ta.explanation.approve',       N'Duyệt đơn giải trình thay',       'TA', N'HR duyệt/từ chối đơn giải trình ngoài phân công workflow'),
    ('ta.leave_balance.view',        N'Xem quỹ phép',                    'TA', N'Xem quỹ phép và sổ nghỉ bù'),
    ('ta.leave_balance.edit',        N'Sửa quỹ phép',                    'TA', N'Khai báo quỹ phép, điều chỉnh sổ nghỉ bù'),
    ('ta.leave_balance.import',      N'Import quỹ phép',                 'TA', N'Import quỹ phép đầu năm/theo tháng từ Excel'),
    ('ta.timecard.view',             N'Xem bảng công',                   'TA', N'Xem bảng công ngày/tháng trong phạm vi'),
    ('ta.timecard.edit',             N'Sửa tay bảng công',               'TA', N'HR sửa tay kết quả công (lưu riêng, giữ khi tính lại)'),
    ('ta.timecard.approve',          N'Duyệt bảng công thay',            'TA', N'Duyệt/từ chối bảng công đơn vị ngoài phân công workflow'),
    ('ta.timecard.export',           N'Xuất bảng công',                  'TA', N'Xuất Excel tổng hợp công và gọi payroll-feed'),
    ('ta.timecard.manage',           N'Tính lại bảng công',              'TA', N'Chạy tính công lại cho nhân viên/khoảng ngày'),
    ('ta.period.manage',             N'Quản lý kỳ công',                 'TA', N'Mở kỳ, chuyển trạng thái, khóa và mở lại kỳ công')
) AS src ([Code], [Name], [Module], [Description])
ON target.[Code] = src.[Code]
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';

IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Module] = 'TA' AND p.[Code] LIKE 'ta.%'
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] gp
          WHERE gp.[UserGroupId] = @AdminGroupId AND gp.[PermissionId] = p.[Id]
      );
END;
GO

-- =========================================================================
-- PHẦN 3: FEATURE (menu "Chấm công & Nghỉ phép", spec §8)
-- =========================================================================
IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    DECLARE @Features TABLE ([Id] UNIQUEIDENTIFIER, [Code] NVARCHAR(100), [Name] NVARCHAR(200), [Description] NVARCHAR(500),
                             [RoutePath] NVARCHAR(200), [ApiEndpoint] NVARCHAR(250), [ComponentKey] NVARCHAR(100), [Icon] NVARCHAR(100),
                             [OrderIndex] INT, [SupportedActions] NVARCHAR(500));
    INSERT INTO @Features VALUES
    ('E1000000-0000-0000-0000-000000006001', 'ta.timecards',    N'Bảng công',              N'Lưới công tháng, chi tiết ngày, sửa tay, tính lại, xuất Excel', '/ta/timecards',    '/api/v1/ta/timecards',          'TaTimecardPage',     'CalendarCheck', 10, '["view","edit","approve","export","manage"]'),
    ('E1000000-0000-0000-0000-000000006002', 'ta.periods',      N'Kỳ công',                N'Mở kỳ, xác nhận, duyệt đơn vị, khóa/mở lại kỳ',                  '/ta/periods',      '/api/v1/ta/periods',            'TaPeriodPage',       'Lock',          20, '["view","manage"]'),
    ('E1000000-0000-0000-0000-000000006003', 'ta.requests',     N'Đơn từ chấm công',       N'Đơn nghỉ, công tác, OT, vào trễ/ra sớm, giải trình',             '/ta/requests',     '/api/v1/ta/leave-requests',     'TaRequestPage',      'FileClock',     30, '["view","create","approve"]'),
    ('E1000000-0000-0000-0000-000000006004', 'ta.logs',         N'Log chấm công',          N'Log từ máy, mobile, web, import, giải trình; thiết bị',          '/ta/logs',         '/api/v1/ta/logs',               'TaLogPage',          'Fingerprint',   40, '["view","create","import","export","delete"]'),
    ('E1000000-0000-0000-0000-000000006005', 'ta.schedule',     N'Lịch làm việc',          N'Gán lịch tuần theo phạm vi, đổi ca theo ngày',                   '/ta/schedule',     '/api/v1/ta/schedule/assignments','TaSchedulePage',    'CalendarDays',  50, '["view","edit","import"]'),
    ('E1000000-0000-0000-0000-000000006006', 'ta.leave_balance',N'Quỹ phép & nghỉ bù',     N'Quỹ phép HR khai báo, sổ nghỉ bù từ OT',                         '/ta/leave-balance','/api/v1/ta/leave-balances',     'TaLeaveBalancePage', 'Wallet',        60, '["view","edit","import"]'),
    ('E1000000-0000-0000-0000-000000006007', 'ta.setup',        N'Cấu hình chấm công',     N'Ca, mẫu lịch, quy tắc, bộ hệ số OT, loại nghỉ, cài đặt pháp nhân','/ta/setup',        '/api/v1/ta/setup/shifts',       'TaSetupPage',        'Settings2',     70, '["view","manage"]');

    MERGE [dbo].[System_Features] AS target
    USING (SELECT f.*, m.[Id] AS [ModuleId] FROM @Features f JOIN [dbo].[System_Modules] m ON m.[Code] = 'TA') AS src
    ON (target.[Code] = src.[Code])
    WHEN MATCHED THEN
        UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description], target.[RoutePath] = src.[RoutePath],
                   target.[ApiEndpoint] = src.[ApiEndpoint], target.[ComponentKey] = src.[ComponentKey], target.[Icon] = src.[Icon],
                   target.[OrderIndex] = src.[OrderIndex], target.[SupportedActions] = src.[SupportedActions], target.[ModuleId] = src.[ModuleId]
    WHEN NOT MATCHED THEN
        INSERT ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey], [Icon], [OrderIndex],
                [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        VALUES (src.[Id], src.[ModuleId], src.[Code], src.[Name], src.[Description], 'Screen', src.[RoutePath], src.[ApiEndpoint], src.[ComponentKey],
                src.[Icon], src.[OrderIndex], src.[SupportedActions], 'Active', 'HR Operations', 'Confidential', 1, SYSUTCDATETIME());
END;
GO

PRINT '--- Migration 20261204_0099 completed ---';
GO
