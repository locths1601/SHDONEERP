-- =========================================================================
-- MIGRATION: 20261205_0147_TaPeriodUnitApproval.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-5; ticket T35 — duyệt bảng công theo đơn vị)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.5 (Ta_TimecardApprovals, TA-DEC-03), §5.1 (ManagerApproving → Locked)
-- Mô tả:
--   1. Ta_TimecardApprovalEmployees — nhân viên nào thuộc đối tượng duyệt nào của kỳ. Là KẾT QUẢ của quy tắc "nhân viên thuộc
--      đơn vị nào" (Q-UNIT-1, TBD – owner decision pending; mặc định: đơn vị của phân công chính ngày cuối kỳ), được ghi khi
--      kỳ vào ManagerApproving / HR cập nhật đơn vị duyệt. Mọi chỗ khác (đưa về chờ duyệt khi dữ liệu đổi, danh sách nhân viên
--      của đơn vị, điều kiện khóa kỳ) đọc bảng này — đổi quy tắc chỉ đổi một lớp trong Application, không đổi SQL.
--      Mỗi nhân viên thuộc đúng một đối tượng duyệt trong một kỳ (UQ PeriodId + EmployeeId).
--   2. Quy trình TA_TIMECARD_APPROVAL (Workflow Engine FND-03): mặc định 1 cấp. Chuỗi nhiều cấp (TA-DEC-03, ví dụ trưởng phòng →
--      giám đốc khối) cấu hình bằng phiên bản mới của định nghĩa: mỗi bước trung gian là một trạng thái stateType 1, transition
--      Approve tới bước sau có targetStatus 1 (Pending). Người duyệt từng cấp do Application tính (engine không tự giao).
--      requiredPermission = ta.timecard.approve (quyền duyệt thay), để endpoint workflow chung không cho người ngoài HR tác động.
-- Phụ thuộc: 0098 (Ta_TimecardApprovals, Ta_TimecardPeriods, Hrm_Employees), 0010 + 0013 (Wf_*), 0099 (quyền ta.*).
-- Safety: Idempotent (IF OBJECT_ID / NOT EXISTS theo Code), không sửa định nghĩa đã có, không dynamic SQL, không NOLOCK.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0147: TA period unit approval ---';
GO

-- =========================================================================
-- PHẦN 1: NHÂN VIÊN CỦA TỪNG ĐỐI TƯỢNG DUYỆT
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_TimecardApprovalEmployees]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_TimecardApprovalEmployees] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_TimecardApprovalEmployees_Id] DEFAULT NEWSEQUENTIALID(),
        [ApprovalId] UNIQUEIDENTIFIER NOT NULL,
        [PeriodId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_TimecardApprovalEmployees_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ta_TimecardApprovalEmployees] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_TimecardApprovalEmployees_Approval] FOREIGN KEY ([ApprovalId]) REFERENCES [dbo].[Ta_TimecardApprovals] ([Id]),
        CONSTRAINT [FK_Ta_TimecardApprovalEmployees_Period] FOREIGN KEY ([PeriodId]) REFERENCES [dbo].[Ta_TimecardPeriods] ([Id]),
        CONSTRAINT [FK_Ta_TimecardApprovalEmployees_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [UQ_Ta_TimecardApprovalEmployees_PeriodEmployee] UNIQUE ([PeriodId], [EmployeeId])
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Ta_TimecardApprovalEmployees_Approval' AND [object_id] = OBJECT_ID(N'[dbo].[Ta_TimecardApprovalEmployees]'))
    CREATE NONCLUSTERED INDEX [IX_Ta_TimecardApprovalEmployees_Approval] ON [dbo].[Ta_TimecardApprovalEmployees] ([ApprovalId]) INCLUDE ([EmployeeId]);
GO

-- =========================================================================
-- PHẦN 2: QUY TRÌNH DUYỆT BẢNG CÔNG ĐƠN VỊ (mặc định 1 cấp)
-- =========================================================================
DECLARE @DefinitionId UNIQUEIDENTIFIER = 'D1000000-0000-0000-0000-000000014701';
DECLARE @Json NVARCHAR(MAX) = N'{
    "version": 1,
    "initialState": "PendingApproval",
    "states": [
        { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1, "description": "Bảng công đơn vị chờ trưởng đơn vị (hoặc người có quyền duyệt thay) cho ý kiến" },
        { "code": "Approved", "name": "Đã duyệt", "stateType": 3, "description": "Bảng công đơn vị được duyệt" },
        { "code": "Rejected", "name": "Từ chối", "stateType": 4, "description": "Bảng công đơn vị bị trả lại để HR chỉnh" }
    ],
    "transitions": [
        { "id": "approve", "fromState": "PendingApproval", "toState": "Approved", "action": "Approve", "requiredPermission": "ta.timecard.approve", "targetStatus": 2, "requiresComment": false },
        { "id": "reject", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "ta.timecard.approve", "targetStatus": 3, "requiresComment": true }
    ]
}';

INSERT INTO [dbo].[Wf_Definitions] ([Id], [Code], [Name], [Description], [EntityType], [Version], [InitialState], [DefinitionJson], [IsActive], [CreatedAtUtc])
SELECT @DefinitionId, N'TA_TIMECARD_APPROVAL', N'Duyệt bảng công đơn vị',
       N'Mỗi đơn vị của kỳ công một đối tượng duyệt (TA-DEC-03). Mặc định 1 cấp: trưởng đơn vị, không có thì trưởng đơn vị cha, không có nữa thì người có quyền ta.timecard.approve (Q-UNIT-1, TBD).',
       N'TaTimecardApproval', 1, N'PendingApproval', @Json, 1, SYSUTCDATETIME()
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Wf_Definitions] d WHERE d.[Code] = N'TA_TIMECARD_APPROVAL');

INSERT INTO [dbo].[Wf_DefinitionVersions] ([Id], [DefinitionId], [Version], [InitialState], [DefinitionJson], [Status], [PublishedAtUtc])
SELECT NEWID(), d.[Id], 1, d.[InitialState], d.[DefinitionJson], N'Published', SYSUTCDATETIME()
FROM [dbo].[Wf_Definitions] d
WHERE d.[Id] = @DefinitionId AND d.[Code] = N'TA_TIMECARD_APPROVAL'
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Wf_DefinitionVersions] v WHERE v.[DefinitionId] = d.[Id]);
GO

PRINT '--- Migration 20261205_0147 completed ---';
GO
