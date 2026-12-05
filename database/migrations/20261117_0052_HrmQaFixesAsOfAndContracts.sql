-- =========================================================================
-- MIGRATION: 20261117_0052_HrmQaFixesAsOfAndContracts.sql
-- Module: HRM — sửa lỗi sau đợt kiểm thử 17/11/2026 (docs/qa/HRM_TestCases_2026-11-17.xlsx)
-- Mô tả:
--   1. sp_Hrm_Employee_AsOfDate (BUG-01, BUG-02, BUG-10):
--      - Trạng thái tại ngày tra cứu suy ra từ HĐ có hiệu lực ngày đó (HĐ thử việc → Probation), không lấy trạng thái hiện tại.
--      - Người đã có ngày nghỉ việc vẫn hiện ở các ngày trước / bằng ngày nghỉ (phân công cũ bị bỏ cờ "chính" khi nghỉ việc).
--      - Trả thêm loại HĐ tại ngày đó (ContractTypeName); tên quản lý trống trả NULL thay vì " ".
--   2. sp_Hrm_EmploymentContract_GetAll (BUG-06, BUG-08): trả tên loại HĐ và nhóm (Probation / FixedTerm / Indefinite / Other)
--      theo danh mục loại HĐ (kể cả mã cũ Probation / DefinitePeriod / IndefinitePeriod).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_AsOfDate]
    @AsOfDate DATE,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @DepartmentName NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        e.[Id] AS [EmployeeId],
        e.[EmployeeCode],
        CONCAT(per.[LastName], ' ', per.[FirstName]) AS [FullName],
        emp.[Id] AS [EmploymentId],
        emp.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        wa.[Id] AS [WorkAssignmentId],
        wa.[DepartmentName],
        wa.[TeamName],
        wa.[PositionTitle],
        wa.[JobGrade],
        wa.[ReportingManagerEmployeeId],
        NULLIF(LTRIM(RTRIM(CONCAT(mper.[LastName], ' ', mper.[FirstName]))), N'') AS [ReportingManagerFullName],
        wa.[EffectiveFrom],
        wa.[EffectiveTo],
        COALESCE(ct.[Name], c.[ContractType]) AS [ContractTypeName],
        CASE
            WHEN emp.[Status] IN (N'Active', N'Probation', N'Terminated') THEN
                CASE
                    WHEN c.[Id] IS NULL THEN CASE WHEN emp.[Status] = N'Terminated' THEN N'Active' ELSE emp.[Status] END
                    WHEN ct.[IsProbation] = 1 OR c.[ContractType] IN (N'Probation', N'ProbationAgreement') THEN N'Probation'
                    ELSE N'Active'
                END
            ELSE emp.[Status]
        END AS [EmploymentStatus]
    FROM [dbo].[Hrm_Employees] e
    INNER JOIN [dbo].[Party_Persons] per ON e.[PartyId] = per.[PartyId]
    INNER JOIN [dbo].[Hrm_Employments] emp ON emp.[EmployeeId] = e.[Id]
        AND emp.[StartDate] <= @AsOfDate
        AND (emp.[EndDate] IS NULL OR emp.[EndDate] >= @AsOfDate)
    INNER JOIN [dbo].[Org_LegalEntities] le ON emp.[LegalEntityId] = le.[Id]
    CROSS APPLY (
        SELECT TOP 1 w.*
        FROM [dbo].[Hrm_WorkAssignments] w
        WHERE w.[EmploymentId] = emp.[Id]
          AND w.[EffectiveFrom] <= @AsOfDate
          AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @AsOfDate)
          -- phân công chính; người đã nghỉ việc thì phân công cũ bị bỏ cờ chính — vẫn lấy phân công còn hiệu lực ngày đó
          AND (w.[IsPrimary] = 1 OR emp.[Status] = N'Terminated')
        ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC
    ) wa
    OUTER APPLY (
        SELECT TOP 1 k.[Id], k.[ContractType]
        FROM [dbo].[Hrm_EmploymentContracts] k
        WHERE k.[EmploymentId] = emp.[Id]
          AND k.[Status] NOT IN (N'Cancelled', N'Draft')
          AND k.[EffectiveFrom] <= @AsOfDate
          AND (k.[EffectiveTo] IS NULL OR k.[EffectiveTo] >= @AsOfDate)
        ORDER BY k.[EffectiveFrom] DESC
    ) c
    OUTER APPLY (
        SELECT TOP 1 t.[Name], t.[IsProbation]
        FROM [dbo].[Hrm_ContractTypes] t
        WHERE t.[Code] = c.[ContractType] AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = emp.[LegalEntityId])
        ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 1 ELSE 0 END
    ) ct
    LEFT JOIN [dbo].[Hrm_Employees] me ON wa.[ReportingManagerEmployeeId] = me.[Id]
    LEFT JOIN [dbo].[Party_Persons] mper ON me.[PartyId] = mper.[PartyId]
    WHERE (@LegalEntityId IS NULL OR emp.[LegalEntityId] = @LegalEntityId)
      AND (@DepartmentName IS NULL OR wa.[DepartmentName] = @DepartmentName)
    ORDER BY wa.[DepartmentName], e.[EmployeeCode];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_EmploymentContract_GetAll]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        c.Id,
        c.EmploymentId,
        e.Id AS EmployeeId,
        e.EmployeeCode,
        p.LastName + ' ' + p.FirstName AS EmployeeFullName,
        le.Name AS LegalEntityName,
        e.Department,
        c.ContractNumber,
        c.ContractType,
        COALESCE(ct.[Name],
            CASE c.ContractType
                WHEN N'Probation' THEN N'Thỏa thuận thử việc'
                WHEN N'ProbationAgreement' THEN N'Thỏa thuận thử việc'
                WHEN N'DefinitePeriod' THEN N'HĐLĐ xác định thời hạn'
                WHEN N'IndefinitePeriod' THEN N'HĐLĐ không xác định thời hạn'
                ELSE c.ContractType
            END) AS ContractTypeName,
        CASE
            WHEN ct.[IsProbation] = 1 OR c.ContractType IN (N'Probation', N'ProbationAgreement') THEN N'Probation'
            WHEN ct.[LegalCategory] = N'LaborContract' AND ct.[HasFixedTerm] = 0 THEN N'Indefinite'
            WHEN c.ContractType = N'IndefinitePeriod' THEN N'Indefinite'
            WHEN ct.[LegalCategory] = N'LaborContract' AND ct.[HasFixedTerm] = 1 THEN N'FixedTerm'
            WHEN c.ContractType = N'DefinitePeriod' THEN N'FixedTerm'
            ELSE N'Other'
        END AS ContractCategory,
        c.SignDate,
        c.EffectiveFrom,
        c.EffectiveTo,
        c.SignerRepresentativeName,
        c.Status,
        c.Notes,
        (SELECT COUNT(1) FROM Hrm_ContractAmendments a WHERE a.ContractId = c.Id) AS AmendmentCount,
        c.CreatedAtUtc
    FROM Hrm_EmploymentContracts c
    INNER JOIN Hrm_Employments emp ON c.EmploymentId = emp.Id
    INNER JOIN Hrm_Employees e ON emp.EmployeeId = e.Id
    INNER JOIN Party_Persons p ON e.PartyId = p.PartyId
    INNER JOIN Org_LegalEntities le ON emp.LegalEntityId = le.Id
    OUTER APPLY (
        SELECT TOP 1 t.[Name], t.[IsProbation], t.[HasFixedTerm], t.[LegalCategory]
        FROM Hrm_ContractTypes t
        WHERE t.[Code] = c.ContractType AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = emp.LegalEntityId)
        ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 1 ELSE 0 END
    ) ct
    WHERE (@LegalEntityId IS NULL OR emp.LegalEntityId = @LegalEntityId)
      AND (@SearchTerm IS NULL OR c.ContractNumber LIKE '%' + @SearchTerm + '%' OR p.FirstName LIKE '%' + @SearchTerm + '%' OR p.LastName LIKE '%' + @SearchTerm + '%' OR e.EmployeeCode LIKE '%' + @SearchTerm + '%')
    ORDER BY c.SignDate DESC;
END;
GO

PRINT '--- Migration 20261117_0052 completed ---';
GO
