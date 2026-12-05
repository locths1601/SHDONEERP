-- =========================================================================
-- MIGRATION: 20261127_0073_HrmOffboardingContactRefs.sql
-- Module: HRM — Nghỉ việc: mã định danh người liên quan cho nút liên hệ nhanh (PO 27/11/2026)
-- Mô tả:
--   1. fn_Hrm_EmploymentSnapshot (+ManagerEmployeeId, ManagerEmployeeCode) — "Đơn nghỉ việc của tôi" và hồ sơ nghỉ việc
--      hiện quản lý trực tiếp kèm mã NV + thẻ liên hệ.
--   2. sp_Hrm_Offboarding_GetById chọn thêm 2 cột trên (bước duyệt vốn đã trả ApproverUserId / DecidedByUserId).
--   Sao chép nguyên định nghĩa từ 20261127_0066, CHỈ thêm cột.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0073: offboarding contact refs ---';
GO

CREATE OR ALTER FUNCTION [dbo].[fn_Hrm_EmploymentSnapshot] (@EmploymentId UNIQUEIDENTIFIER, @AsOf DATE)
RETURNS TABLE
AS
RETURN
    SELECT
        m.[Id] AS [EmploymentId], m.[EmployeeId], m.[LegalEntityId], m.[StartDate] AS [JoinedDate],
        e.[EmployeeCode], e.[UserId] AS [EmployeeUserId],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [EmployeeName],
        COALESCE(wa.[PositionTitle], e.[JobTitle]) AS [PositionName],
        COALESCE(wa.[DepartmentName], e.[Department]) AS [Department],
        ISNULL(le.[Name], N'') AS [LegalEntityName],
        CASE WHEN me.[Id] IS NULL THEN NULL
             ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(mp.[LastName], N' ', mp.[FirstName]))), N''), me.[EmployeeCode]) END AS [ManagerName],
        me.[Id] AS [ManagerEmployeeId], me.[EmployeeCode] AS [ManagerEmployeeCode],
        COALESCE(ctn.[Name], ct.[ContractType]) AS [CurrentContractTypeName],
        ct.[EffectiveTo] AS [CurrentContractTo]
    FROM [dbo].[Hrm_Employments] m
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = m.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = m.[LegalEntityId]
    OUTER APPLY (
        SELECT TOP 1 w.[PositionTitle], w.[DepartmentName], w.[ReportingManagerEmployeeId]
        FROM [dbo].[Hrm_WorkAssignments] w
        WHERE w.[EmploymentId] = m.[Id] AND w.[EffectiveFrom] <= @AsOf
        ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC
    ) wa
    LEFT JOIN [dbo].[Hrm_Employees] me ON me.[Id] = COALESCE(wa.[ReportingManagerEmployeeId], e.[DirectManagerEmployeeId])
    LEFT JOIN [dbo].[Party_Persons] mp ON mp.[PartyId] = me.[PartyId]
    OUTER APPLY (
        SELECT TOP 1 c.[ContractType], c.[EffectiveTo]
        FROM [dbo].[Hrm_EmploymentContracts] c
        WHERE c.[EmploymentId] = m.[Id] AND c.[Status] NOT IN (N'Cancelled', N'Draft')
          AND c.[EffectiveFrom] <= @AsOf AND (c.[EffectiveTo] IS NULL OR c.[EffectiveTo] >= @AsOf)
        ORDER BY c.[EffectiveFrom] DESC
    ) ct
    OUTER APPLY (
        SELECT TOP 1 t.[Name]
        FROM [dbo].[Hrm_ContractTypes] t
        WHERE t.[Code] = ct.[ContractType] AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = m.[LegalEntityId])
        ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 1 ELSE 0 END
    ) ctn
    WHERE m.[Id] = @EmploymentId;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Offboarding_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);

    SELECT
        c.[Id], c.[CaseNumber], c.[EmployeeId], c.[EmploymentId], s.[EmployeeCode], s.[EmployeeName], s.[EmployeeUserId],
        s.[PositionName], s.[Department], c.[LegalEntityId], s.[LegalEntityName], s.[ManagerName], s.[ManagerEmployeeId], s.[ManagerEmployeeCode], s.[JoinedDate],
        s.[CurrentContractTypeName], s.[CurrentContractTo],
        c.[Channel], c.[Status], c.[SubmittedDate], c.[RequestedLastDay], c.[ApprovedLastDay],
        c.[TerminationReasonId], ISNULL(r.[Name], N'') AS [ReasonName], ISNULL(g.[Name], N'') AS [ReasonGroupName], c.[ReasonNote],
        c.[RehireEligible], c.[ExitInterviewRequired], c.[ExitInterviewWaiverReason], c.[AccountLockMode], c.[AccountLockedAtUtc],
        c.[LetterFileName], c.[CurrentStepNo], cu.[FullName] AS [CreatedByName], c.[CreatedAtUtc], c.[SubmittedAtUtc],
        c.[DecisionComment], c.[CancelReason], c.[UndoJson], c.[RowVersion],
        ei.[Id] AS [ExitInterviewId], ei.[Status] AS [ExitInterviewStatus], ei.[DueDate] AS [ExitInterviewDueDate]
    FROM [dbo].[Hrm_OffboardingCases] c
    CROSS APPLY [dbo].[fn_Hrm_EmploymentSnapshot](c.[EmploymentId], @Today) s
    LEFT JOIN [dbo].[Hrm_TerminationReasons] r ON r.[Id] = c.[TerminationReasonId]
    LEFT JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = r.[GroupId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = c.[CreatedByUserId]
    LEFT JOIN [dbo].[Hrm_ExitInterviews] ei ON ei.[OffboardingCaseId] = c.[Id]
    WHERE c.[Id] = @Id;

    SELECT
        a.[Id], a.[StepNo], a.[StepName], a.[ApproverType], a.[ApproverDisplay], a.[ApproverUserId], a.[ApproverPermission],
        a.[Status], a.[CanAdjustOutcome], a.[ActivatedAtUtc], a.[DueAtUtc], a.[DecidedByUserId], du.[FullName] AS [DecidedByName],
        a.[DecidedAtUtc], a.[Comment], a.[Note]
    FROM [dbo].[Hrm_ApprovalTasks] a
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = a.[DecidedByUserId]
    WHERE a.[ProcessCode] = N'OFFBOARDING' AND a.[EntityId] = @Id
    ORDER BY a.[StepNo];
END;
GO

PRINT '--- Migration 20261127_0073 completed ---';
