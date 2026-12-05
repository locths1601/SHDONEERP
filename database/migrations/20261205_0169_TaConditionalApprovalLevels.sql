-- =========================================================================
-- MIGRATION: 20261205_0169_TaConditionalApprovalLevels.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T29 — cấp duyệt bổ sung theo điều kiện)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4 (TA-DEC-04: mặc định 1 cấp quản lý trực tiếp; mỗi loại đơn thêm cấp theo điều kiện)
-- Mô tả:
--   1. Ta_ApprovalLevelRules — HR khai báo theo PHÁP NHÂN + LOẠI ĐƠN: khi đơn khớp điều kiện (nghỉ trên N ngày, công tác nước
--      ngoài, OT trong tháng trên N giờ, hoặc mọi đơn) thì thêm một cấp duyệt sau quản lý trực tiếp, do một nhân viên cụ thể
--      (hoặc người có quyền duyệt thay của pháp nhân khi để trống) quyết định. Workflow Engine không đánh giá điều kiện
--      (notes 01 §3) nên điều kiện nằm ở bảng này và do nhân duyệt của TA đánh giá lúc gửi duyệt.
--      Q-APPR-2 (TBD – default applied): migration KHÔNG seed quy tắc nào → mọi đơn vẫn 1 cấp như T19 cho tới khi HR cấu hình.
--   2. Ta_RequestApprovalSteps — chuỗi cấp ĐÃ CHỐT của từng đơn (chỉ ghi khi đơn có từ 2 cấp): người duyệt từng cấp, ai đã
--      quyết định, lúc nào. Sửa / xóa quy tắc sau đó không đổi đơn đã gửi.
--   3. Phiên bản 2 của năm quy trình duyệt đơn TA (0112): thêm trạng thái PendingExtraApproval và hành động ApproveLevel
--      (duyệt một cấp, chuyển cấp sau). Duyệt / từ chối ở cấp cuối vẫn là Approve / Reject. Instance đang chờ đã ghim phiên
--      bản 1 nên không đổi (đơn đó cũng không có cấp bổ sung).
-- Phụ thuộc: 0098 (Org_LegalEntities, Hrm_Employees), 0010 + 0013 (Wf_*), 0112 (quy trình TA_*_APPROVAL phiên bản 1).
-- Safety: Idempotent (IF OBJECT_ID / NOT EXISTS / chỉ nâng định nghĩa đang ở phiên bản 1), không dynamic SQL, không NOLOCK.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0169: TA conditional approval levels ---';
GO

-- =========================================================================
-- PHẦN 1: QUY TẮC THÊM CẤP DUYỆT
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_ApprovalLevelRules]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_ApprovalLevelRules] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_ApprovalLevelRules_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [RequestType] NVARCHAR(20) NOT NULL,
        [ConditionType] NVARCHAR(30) NOT NULL,
        [Threshold] DECIMAL(9,2) NULL,
        -- NULL = người có quyền duyệt thay ({loại đơn}.approve) của pháp nhân.
        [ApproverEmployeeId] UNIQUEIDENTIFIER NULL,
        [SortOrder] INT NOT NULL CONSTRAINT [DF_Ta_ApprovalLevelRules_SortOrder] DEFAULT 1,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_ApprovalLevelRules_IsActive] DEFAULT 1,
        [Note] NVARCHAR(500) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_ApprovalLevelRules_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_ApprovalLevelRules] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_ApprovalLevelRules_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_ApprovalLevelRules_Approver] FOREIGN KEY ([ApproverEmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [CK_Ta_ApprovalLevelRules_RequestType] CHECK ([RequestType] IN (N'Leave', N'Mission', N'Ot', N'LateEarly', N'Explanation')),
        -- Mỗi điều kiện chỉ dùng cho loại đơn của nó (Always: mọi loại); ngưỡng có khi và chỉ khi điều kiện cần ngưỡng.
        CONSTRAINT [CK_Ta_ApprovalLevelRules_Condition] CHECK (
               ([ConditionType] = N'Always' AND [Threshold] IS NULL)
            OR ([ConditionType] = N'LeaveDaysAbove' AND [RequestType] = N'Leave' AND [Threshold] > 0)
            OR ([ConditionType] = N'MissionOverseas' AND [RequestType] = N'Mission' AND [Threshold] IS NULL)
            OR ([ConditionType] = N'OtMonthHoursAbove' AND [RequestType] = N'Ot' AND [Threshold] > 0)),
        CONSTRAINT [CK_Ta_ApprovalLevelRules_SortOrder] CHECK ([SortOrder] BETWEEN 1 AND 99)
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Ta_ApprovalLevelRules_LegalEntityType' AND [object_id] = OBJECT_ID(N'[dbo].[Ta_ApprovalLevelRules]'))
    CREATE NONCLUSTERED INDEX [IX_Ta_ApprovalLevelRules_LegalEntityType] ON [dbo].[Ta_ApprovalLevelRules] ([LegalEntityId], [RequestType], [SortOrder]) INCLUDE ([IsActive]);
GO

-- =========================================================================
-- PHẦN 2: CHUỖI CẤP ĐÃ CHỐT CỦA TỪNG ĐƠN
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_RequestApprovalSteps]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_RequestApprovalSteps] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_RequestApprovalSteps_Id] DEFAULT NEWSEQUENTIALID(),
        [WorkflowInstanceId] UNIQUEIDENTIFIER NOT NULL,
        [RequestType] NVARCHAR(20) NOT NULL,
        [RequestId] UNIQUEIDENTIFIER NOT NULL,
        [LevelNo] INT NOT NULL,
        -- Quy tắc sinh ra cấp; NULL = cấp quản lý trực tiếp. Không khóa ngoại: quy tắc xóa được mà bước của đơn cũ vẫn còn.
        [RuleId] UNIQUEIDENTIFIER NULL,
        [Description] NVARCHAR(300) NOT NULL,
        -- NULL = người có quyền duyệt thay của pháp nhân.
        [ApproverUserId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(20) NOT NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecidedAtUtc] DATETIME2 NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_RequestApprovalSteps_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ta_RequestApprovalSteps] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_RequestApprovalSteps_Instance] FOREIGN KEY ([WorkflowInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]),
        CONSTRAINT [FK_Ta_RequestApprovalSteps_Approver] FOREIGN KEY ([ApproverUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_Ta_RequestApprovalSteps_DecidedBy] FOREIGN KEY ([DecidedByUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [UQ_Ta_RequestApprovalSteps_InstanceLevel] UNIQUE ([WorkflowInstanceId], [LevelNo]),
        CONSTRAINT [CK_Ta_RequestApprovalSteps_Level] CHECK ([LevelNo] >= 1),
        CONSTRAINT [CK_Ta_RequestApprovalSteps_Status] CHECK ([Status] IN (N'Waiting', N'Pending', N'Approved', N'Rejected', N'Cancelled')),
        CONSTRAINT [CK_Ta_RequestApprovalSteps_RequestType] CHECK ([RequestType] IN (N'Leave', N'Mission', N'Ot', N'LateEarly', N'Explanation'))
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Ta_RequestApprovalSteps_Request' AND [object_id] = OBJECT_ID(N'[dbo].[Ta_RequestApprovalSteps]'))
    CREATE NONCLUSTERED INDEX [IX_Ta_RequestApprovalSteps_Request] ON [dbo].[Ta_RequestApprovalSteps] ([RequestType], [RequestId]) INCLUDE ([LevelNo], [Status]);
GO

-- =========================================================================
-- PHẦN 3: PHIÊN BẢN 2 CỦA NĂM QUY TRÌNH DUYỆT ĐƠN TA (nhiều cấp)
-- =========================================================================
DECLARE @Types TABLE (
    [Code] NVARCHAR(100) NOT NULL,
    [ApprovePermission] NVARCHAR(100) NOT NULL
);
INSERT INTO @Types ([Code], [ApprovePermission]) VALUES
    ('TA_LEAVE_REQUEST_APPROVAL',      'ta.leave_request.approve'),
    ('TA_MISSION_REQUEST_APPROVAL',    'ta.mission_request.approve'),
    ('TA_OT_REQUEST_APPROVAL',         'ta.ot_request.approve'),
    ('TA_LATE_EARLY_REQUEST_APPROVAL', 'ta.late_early_request.approve'),
    ('TA_EXPLANATION_APPROVAL',        'ta.explanation.approve');

-- {{APPROVE}} = mã quyền duyệt thay của loại đơn (hằng số ở bảng trên, không phải dữ liệu người dùng).
DECLARE @Template NVARCHAR(MAX) = N'{
    "version": 2,
    "initialState": "PendingApproval",
    "states": [
        { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1, "description": "Đơn chờ quản lý trực tiếp (hoặc người có quyền duyệt thay) cho ý kiến" },
        { "code": "PendingExtraApproval", "name": "Chờ duyệt cấp bổ sung", "stateType": 2, "description": "Cấp trước đã duyệt; đơn chờ người duyệt của cấp bổ sung (TA-DEC-04)" },
        { "code": "Approved", "name": "Đã duyệt", "stateType": 3, "description": "Đơn được duyệt ở cấp cuối — bảng công tính theo đơn" },
        { "code": "Rejected", "name": "Từ chối", "stateType": 4, "description": "Đơn không được duyệt" },
        { "code": "Cancelled", "name": "Đã hủy", "stateType": 5, "description": "Đơn bị hủy trước khi có quyết định" }
    ],
    "transitions": [
        { "id": "approve", "fromState": "PendingApproval", "toState": "Approved", "action": "Approve", "requiredPermission": "{{APPROVE}}", "targetStatus": 2, "requiresComment": false },
        { "id": "reject", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "{{APPROVE}}", "targetStatus": 3, "requiresComment": true },
        { "id": "approve-level", "fromState": "PendingApproval", "toState": "PendingExtraApproval", "action": "ApproveLevel", "requiredPermission": "{{APPROVE}}", "targetStatus": 1, "requiresComment": false },
        { "id": "approve-level-next", "fromState": "PendingExtraApproval", "toState": "PendingExtraApproval", "action": "ApproveLevel", "requiredPermission": "{{APPROVE}}", "targetStatus": 1, "requiresComment": false },
        { "id": "approve-extra", "fromState": "PendingExtraApproval", "toState": "Approved", "action": "Approve", "requiredPermission": "{{APPROVE}}", "targetStatus": 2, "requiresComment": false },
        { "id": "reject-extra", "fromState": "PendingExtraApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "{{APPROVE}}", "targetStatus": 3, "requiresComment": true }
    ]
}';

-- Phiên bản xuất bản số 2 (bất biến) — chỉ cho định nghĩa đang ở phiên bản 1 (chưa có ai nâng tiếp).
INSERT INTO [dbo].[Wf_DefinitionVersions] ([Id], [DefinitionId], [Version], [InitialState], [DefinitionJson], [Status], [PublishedAtUtc])
SELECT NEWID(), d.[Id], 2, N'PendingApproval', REPLACE(@Template, N'{{APPROVE}}', t.[ApprovePermission]), N'Published', SYSUTCDATETIME()
FROM @Types t
JOIN [dbo].[Wf_Definitions] d ON d.[Code] = t.[Code]
WHERE d.[Version] = 1
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Wf_DefinitionVersions] v WHERE v.[DefinitionId] = d.[Id] AND v.[Version] = 2);

-- Instance MỚI ghim phiên bản hiện hành của định nghĩa (WorkflowExecutionService.PrepareStartAsync) → nâng lên 2.
UPDATE d
SET d.[Version] = 2,
    d.[DefinitionJson] = v.[DefinitionJson],
    d.[Description] = N'Mặc định 1 cấp: quản lý trực tiếp, không có thì người có quyền duyệt thay của pháp nhân (TA-DEC-04, Q-APPR-1). '
                    + N'Cấp bổ sung theo điều kiện cấu hình ở Ta_ApprovalLevelRules (T29).',
    d.[UpdatedAtUtc] = SYSUTCDATETIME()
FROM [dbo].[Wf_Definitions] d
JOIN @Types t ON t.[Code] = d.[Code]
JOIN [dbo].[Wf_DefinitionVersions] v ON v.[DefinitionId] = d.[Id] AND v.[Version] = 2
WHERE d.[Version] = 1;
GO

PRINT '--- Migration 20261205_0169 completed ---';
GO
