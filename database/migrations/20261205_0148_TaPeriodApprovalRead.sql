-- =========================================================================
-- MIGRATION: 20261205_0148_TaPeriodApprovalRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-5; ticket T35 — duyệt bảng công theo đơn vị)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.5 (TA-DEC-03), §5.1, §6 (người duyệt theo phân công không cần quyền .approve)
-- Mô tả:
--   1. fn_Ta_PeriodApproval_List      — đối tượng duyệt kèm kỳ, pháp nhân, đơn vị, người được giao (Wf_Instances), số nhân viên.
--   2. sp_Ta_PeriodApproval_GetList   — các đơn vị của MỘT kỳ; cần ta.timecard.view tại pháp nhân của kỳ.
--   3. sp_Ta_PeriodApproval_GetInbox  — hộp "Chờ tôi duyệt": đơn vị Pending / InProgress của kỳ đang ManagerApproving, giao cho
--                                        người gọi, hoặc chưa giao ai mà người gọi có ta.timecard.approve tại pháp nhân của kỳ.
--   4. sp_Ta_PeriodApproval_GetById   — một đơn vị: người được giao, người có ta.timecard.approve hoặc ta.timecard.view tại pháp
--                                        nhân của kỳ.
--   5. sp_Ta_PeriodApproval_GetEmployees — tổng công trong kỳ của từng nhân viên thuộc đơn vị (giá trị engine), cùng phạm vi với 4.
--   6. sp_Ta_Period_GetLockBlockers   — thay bản của 0137: thêm EmployeesWithoutApprovalCount (nhân viên có ngày công trong kỳ chưa
--                                        thuộc đối tượng duyệt nào) — cũng chặn khóa kỳ.
-- Phụ thuộc: 0098, 0137, 0147 (Ta_TimecardApprovalEmployees), 0080 (fn_Hrm_AllowedLegalEntities), 0100 (fn_Ta_CanSee).
-- Phạm vi: FAIL-CLOSED — @CurrentUserId NULL / tài khoản Inactive / không được giao và không có quyền => không dòng nào.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng, không seed dữ liệu.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0148: TA period approval read ---';
GO

-- =========================================================================
-- 1. Danh sách chung (không lọc quyền — chỉ dùng bên trong các thủ tục dưới)
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_PeriodApproval_List]()
RETURNS TABLE
AS
RETURN
    SELECT a.[Id], a.[PeriodId], p.[Code] AS [PeriodCode], p.[FromDate] AS [PeriodFromDate], p.[ToDate] AS [PeriodToDate],
           p.[Status] AS [PeriodStatus], p.[LegalEntityId], le.[Name] AS [LegalEntityName],
           a.[OrgUnitId], u.[Code] AS [OrgUnitCode], u.[Name] AS [OrgUnitName], pu.[Name] AS [ParentOrgUnitName],
           a.[Status], a.[CurrentStep], wi.[AssignedUserId], au.[FullName] AS [AssignedUserName], wi.[Status] AS [WorkflowStatus],
           (SELECT COUNT(1) FROM [dbo].[Ta_TimecardApprovalEmployees] m WHERE m.[ApprovalId] = a.[Id]) AS [EmployeeCount],
           a.[ResetCount], a.[Comment], a.[ApprovedAtUtc], a.[CreatedAtUtc], a.[UpdatedAtUtc], a.[RowVersion]
    FROM [dbo].[Ta_TimecardApprovals] a
    JOIN [dbo].[Ta_TimecardPeriods] p ON p.[Id] = a.[PeriodId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    JOIN [dbo].[Org_Units] u ON u.[Id] = a.[OrgUnitId]
    LEFT JOIN [dbo].[Org_Units] pu ON pu.[Id] = u.[ParentOrgUnitId]
    LEFT JOIN [dbo].[Wf_Instances] wi ON wi.[Id] = a.[WorkflowInstanceId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = wi.[AssignedUserId];
GO

-- =========================================================================
-- 2. Các đơn vị của một kỳ (màn Kỳ công)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_PeriodApproval_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT x.[Id], x.[PeriodId], x.[PeriodCode], x.[PeriodFromDate], x.[PeriodToDate], x.[PeriodStatus], x.[LegalEntityId], x.[LegalEntityName],
           x.[OrgUnitId], x.[OrgUnitCode], x.[OrgUnitName], x.[ParentOrgUnitName], x.[Status], x.[CurrentStep],
           x.[AssignedUserId], x.[AssignedUserName], CAST(CASE WHEN x.[AssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [AssignedToMe],
           x.[EmployeeCount], x.[ResetCount], x.[Comment], x.[ApprovedAtUtc], x.[CreatedAtUtc], x.[UpdatedAtUtc], x.[RowVersion]
    FROM [dbo].[fn_Ta_PeriodApproval_List]() x
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', x.[LegalEntityId]) v
    WHERE x.[PeriodId] = @PeriodId
    ORDER BY CASE x.[Status] WHEN N'Rejected' THEN 0 WHEN N'Pending' THEN 1 WHEN N'InProgress' THEN 2 ELSE 3 END, x.[OrgUnitName], x.[Id];
END;
GO

-- =========================================================================
-- 3. Hộp "Chờ tôi duyệt"
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_PeriodApproval_GetInbox]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Active BIT = CASE WHEN @CurrentUserId IS NOT NULL
                                    AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
                               THEN 1 ELSE 0 END;

    SELECT x.[Id], x.[PeriodId], x.[PeriodCode], x.[PeriodFromDate], x.[PeriodToDate], x.[PeriodStatus], x.[LegalEntityId], x.[LegalEntityName],
           x.[OrgUnitId], x.[OrgUnitCode], x.[OrgUnitName], x.[ParentOrgUnitName], x.[Status], x.[CurrentStep],
           x.[AssignedUserId], x.[AssignedUserName], CAST(CASE WHEN x.[AssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [AssignedToMe],
           x.[EmployeeCount], x.[ResetCount], x.[Comment], x.[ApprovedAtUtc], x.[CreatedAtUtc], x.[UpdatedAtUtc], x.[RowVersion]
    FROM [dbo].[fn_Ta_PeriodApproval_List]() x
    WHERE @Active = 1
      AND x.[PeriodStatus] = N'ManagerApproving'
      AND x.[Status] IN (N'Pending', N'InProgress')
      AND x.[WorkflowStatus] = N'Pending'
      AND (x.[AssignedUserId] = @CurrentUserId
           OR (x.[AssignedUserId] IS NULL
               AND x.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.timecard.approve') s)))
    ORDER BY x.[PeriodFromDate], x.[OrgUnitName], x.[Id];
END;
GO

-- =========================================================================
-- 4. Một đơn vị
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_PeriodApproval_GetById]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Active BIT = CASE WHEN @CurrentUserId IS NOT NULL
                                    AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
                               THEN 1 ELSE 0 END;

    SELECT x.[Id], x.[PeriodId], x.[PeriodCode], x.[PeriodFromDate], x.[PeriodToDate], x.[PeriodStatus], x.[LegalEntityId], x.[LegalEntityName],
           x.[OrgUnitId], x.[OrgUnitCode], x.[OrgUnitName], x.[ParentOrgUnitName], x.[Status], x.[CurrentStep],
           x.[AssignedUserId], x.[AssignedUserName], CAST(CASE WHEN x.[AssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [AssignedToMe],
           x.[EmployeeCount], x.[ResetCount], x.[Comment], x.[ApprovedAtUtc], x.[CreatedAtUtc], x.[UpdatedAtUtc], x.[RowVersion]
    FROM [dbo].[fn_Ta_PeriodApproval_List]() x
    WHERE @Active = 1
      AND x.[Id] = @Id
      AND (x.[AssignedUserId] = @CurrentUserId
           OR x.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.timecard.approve') s)
           OR x.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.timecard.view') s));
END;
GO

-- =========================================================================
-- 5. Tổng công của từng nhân viên thuộc đơn vị
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_PeriodApproval_GetEmployees]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Active BIT = CASE WHEN @CurrentUserId IS NOT NULL
                                    AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
                               THEN 1 ELSE 0 END;
    DECLARE @PeriodId UNIQUEIDENTIFIER;

    SELECT @PeriodId = x.[PeriodId]
    FROM [dbo].[fn_Ta_PeriodApproval_List]() x
    WHERE @Active = 1
      AND x.[Id] = @Id
      AND (x.[AssignedUserId] = @CurrentUserId
           OR x.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.timecard.approve') s)
           OR x.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.timecard.view') s));

    SELECT m.[EmployeeId], e.[EmployeeCode], LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName], e.[UserId],
           COUNT(d.[Id]) AS [DayCount],
           ISNULL(SUM(d.[RecognizedCardCount]), 0) AS [RecognizedCardCount],
           ISNULL(SUM(d.[WorkingCardCount]), 0) AS [WorkingCardCount],
           ISNULL(SUM(d.[LeavePaidCardCount]), 0) AS [LeavePaidCardCount],
           ISNULL(SUM(d.[LeaveUnpaidCardCount]), 0) AS [LeaveUnpaidCardCount],
           ISNULL(SUM(d.[AbsentCardCount]), 0) AS [AbsentCardCount],
           ISNULL(SUM(d.[HolidayCardCount]), 0) AS [HolidayCardCount],
           ISNULL(SUM(d.[CalculatedLateMinutes]), 0) AS [LateMinutes],
           ISNULL(SUM(d.[CalculatedEarlyMinutes]), 0) AS [EarlyMinutes],
           ISNULL(SUM(d.[OtApprovedMinutes]), 0) AS [OtApprovedMinutes]
    FROM [dbo].[Ta_TimecardApprovalEmployees] m
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = m.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Ta_TimecardDays] d ON d.[EmployeeId] = m.[EmployeeId] AND d.[PeriodId] = m.[PeriodId] AND d.[IsDeleted] = 0
    WHERE @PeriodId IS NOT NULL AND m.[ApprovalId] = @Id
    GROUP BY m.[EmployeeId], e.[EmployeeCode], pp.[LastName], pp.[FirstName], e.[UserId]
    ORDER BY e.[EmployeeCode], m.[EmployeeId];
END;
GO

-- =========================================================================
-- 6. Điều kiện khóa kỳ (thay bản của 0137): thêm nhân viên có ngày công chưa thuộc đối tượng duyệt nào
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Period_GetLockBlockers]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT (SELECT COUNT(1) FROM [dbo].[Ta_TimecardApprovals] a WHERE a.[PeriodId] = p.[Id] AND a.[Status] <> N'Approved') AS [PendingApprovalCount],
           (SELECT COUNT(1) FROM [dbo].[Ta_TimecardConfirmations] c WHERE c.[PeriodId] = p.[Id] AND c.[Status] = N'Disputed') AS [OpenDisputeCount],
           (SELECT COUNT(DISTINCT d.[EmployeeId])
            FROM [dbo].[Ta_TimecardDays] d
            WHERE d.[PeriodId] = p.[Id] AND d.[IsDeleted] = 0
              AND NOT EXISTS (SELECT 1 FROM [dbo].[Ta_TimecardApprovalEmployees] m WHERE m.[PeriodId] = p.[Id] AND m.[EmployeeId] = d.[EmployeeId])) AS [EmployeesWithoutApprovalCount]
    FROM [dbo].[Ta_TimecardPeriods] p
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.period.manage', p.[LegalEntityId]) v
    WHERE p.[Id] = @PeriodId;
END;
GO

PRINT '--- Migration 20261205_0148 done ---';
GO
