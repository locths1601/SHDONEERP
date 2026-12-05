-- =========================================================================
-- MIGRATION: 20261205_0112_TaRequestApprovalWorkflows.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T19 — nhân duyệt + đơn nghỉ)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4 (đơn từ có duyệt, TA-DEC-04), §6 (phân quyền)
-- Mô tả:
--   1. Quy trình duyệt 1 cấp cho NĂM loại đơn TA (Workflow Engine FND-03): nghỉ, công tác, làm thêm giờ, vào trễ / ra sớm,
--      giải trình công. Mỗi loại một định nghĩa vì bước Approve / Reject mang requiredPermission = quyền duyệt thay của
--      ĐÚNG loại đơn đó (ta.<loại>.approve): endpoint workflow chung (api/v1/workflows/instances/{id}/actions) kiểm quyền
--      này, nên người ngoài HR không tác động trực tiếp vào instance của TA được.
--      Người duyệt (quản lý trực tiếp) do nhân duyệt của TA giao và kiểm (ITaApprovalKernel) — engine không tự kiểm người
--      được giao. Hủy không khai thành transition: nhân duyệt hủy instance bằng nghiệp vụ của mình.
--   2. Q-PERM-2 (mặc định đã áp, TBD): nhóm quyền đang có quyền HR của đơn nghỉ (ta.leave_request.view / .create /
--      .approve) được cấp thêm hrm.employee.view để mở được ô chọn nhân viên (endpoint lookup nhân sự cần quyền này).
--      Chỉ cấp cho nhóm có quyền tại thời điểm chạy; nhóm lập sau cần được cấp khi phân quyền.
-- Phụ thuộc: 0010 + 0013 (Wf_*), 0099 (quyền ta.*).
-- Safety: Idempotent (NOT EXISTS theo Code / theo cặp nhóm–quyền), không sửa định nghĩa đã có, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0112: TA request approval workflows ---';
GO

-- =========================================================================
-- PHẦN 1: QUY TRÌNH DUYỆT CỦA NĂM LOẠI ĐƠN
-- =========================================================================
DECLARE @Types TABLE (
    [DefinitionId] UNIQUEIDENTIFIER NOT NULL,
    [Code] NVARCHAR(100) NOT NULL,
    [Name] NVARCHAR(200) NOT NULL,
    [EntityType] NVARCHAR(100) NOT NULL,
    [ApprovePermission] NVARCHAR(100) NOT NULL
);
INSERT INTO @Types ([DefinitionId], [Code], [Name], [EntityType], [ApprovePermission]) VALUES
    ('D1000000-0000-0000-0000-000000011201', 'TA_LEAVE_REQUEST_APPROVAL',      N'Duyệt đơn nghỉ',              'TaLeaveRequest',          'ta.leave_request.approve'),
    ('D1000000-0000-0000-0000-000000011202', 'TA_MISSION_REQUEST_APPROVAL',    N'Duyệt đơn công tác',          'TaMissionRequest',        'ta.mission_request.approve'),
    ('D1000000-0000-0000-0000-000000011203', 'TA_OT_REQUEST_APPROVAL',         N'Duyệt đơn làm thêm giờ',      'TaOtRequest',             'ta.ot_request.approve'),
    ('D1000000-0000-0000-0000-000000011204', 'TA_LATE_EARLY_REQUEST_APPROVAL', N'Duyệt đơn vào trễ / ra sớm',  'TaLateEarlyRequest',      'ta.late_early_request.approve'),
    ('D1000000-0000-0000-0000-000000011205', 'TA_EXPLANATION_APPROVAL',        N'Duyệt giải trình công',       'TaAttendanceExplanation', 'ta.explanation.approve');

-- {{APPROVE}} = mã quyền duyệt thay của loại đơn (hằng số khai báo ở bảng trên, không phải dữ liệu người dùng).
DECLARE @Template NVARCHAR(MAX) = N'{
    "version": 1,
    "initialState": "PendingApproval",
    "states": [
        { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1, "description": "Đơn chờ quản lý trực tiếp (hoặc người có quyền duyệt thay) cho ý kiến" },
        { "code": "Approved", "name": "Đã duyệt", "stateType": 3, "description": "Đơn được duyệt — bảng công tính theo đơn" },
        { "code": "Rejected", "name": "Từ chối", "stateType": 4, "description": "Đơn không được duyệt" },
        { "code": "Cancelled", "name": "Đã hủy", "stateType": 5, "description": "Đơn bị hủy trước khi có quyết định" }
    ],
    "transitions": [
        { "id": "approve", "fromState": "PendingApproval", "toState": "Approved", "action": "Approve", "requiredPermission": "{{APPROVE}}", "targetStatus": 2, "requiresComment": false },
        { "id": "reject", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "{{APPROVE}}", "targetStatus": 3, "requiresComment": true }
    ]
}';

INSERT INTO [dbo].[Wf_Definitions] ([Id], [Code], [Name], [Description], [EntityType], [Version], [InitialState], [DefinitionJson], [IsActive], [CreatedAtUtc])
SELECT t.[DefinitionId], t.[Code], t.[Name],
       N'Duyệt 1 cấp: quản lý trực tiếp của nhân viên; không có thì người có quyền duyệt thay của pháp nhân (TA-DEC-04, Q-APPR-1).',
       t.[EntityType], 1, N'PendingApproval', REPLACE(@Template, N'{{APPROVE}}', t.[ApprovePermission]), 1, SYSUTCDATETIME()
FROM @Types t
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Wf_Definitions] d WHERE d.[Code] = t.[Code]);

-- Phiên bản xuất bản số 1 (bất biến) cho các định nghĩa vừa tạo ở trên.
INSERT INTO [dbo].[Wf_DefinitionVersions] ([Id], [DefinitionId], [Version], [InitialState], [DefinitionJson], [Status], [PublishedAtUtc])
SELECT NEWID(), d.[Id], 1, d.[InitialState], d.[DefinitionJson], N'Published', SYSUTCDATETIME()
FROM @Types t
JOIN [dbo].[Wf_Definitions] d ON d.[Id] = t.[DefinitionId] AND d.[Code] = t.[Code]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Wf_DefinitionVersions] v WHERE v.[DefinitionId] = d.[Id]);
GO

-- =========================================================================
-- PHẦN 2: Q-PERM-2 — nhóm HR của đơn nghỉ được xem danh sách nhân sự (ô chọn nhân viên)
-- =========================================================================
DECLARE @EmployeeViewId UNIQUEIDENTIFIER = (SELECT TOP (1) [Id] FROM [dbo].[Identity_Permissions] WHERE [Code] = 'hrm.employee.view');

IF @EmployeeViewId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT DISTINCT gp.[UserGroupId], @EmployeeViewId, SYSUTCDATETIME()
    FROM [dbo].[Identity_UserGroupPermissions] gp
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
    WHERE p.[Code] IN ('ta.leave_request.view', 'ta.leave_request.create', 'ta.leave_request.approve')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] x
                      WHERE x.[UserGroupId] = gp.[UserGroupId] AND x.[PermissionId] = @EmployeeViewId);
END;
GO

PRINT '--- Migration 20261205_0112 completed ---';
GO
