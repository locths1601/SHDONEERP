-- =========================================================================
-- MIGRATION: 20261118_0055_HrmGridColumns.sql
-- Module: HRM — bổ sung cột cho các lưới Hợp đồng & Phụ lục, Lương & Đãi ngộ, Sổ cái biến động (18/11/2026)
-- Mô tả:
--   1. sp_Hrm_EmploymentContract_GetAll: chức danh, chi nhánh, có file đã ký, quyết định sinh ra HĐ, phụ lục mới nhất, cập nhật lúc.
--   2. sp_Hrm_Compensation_GetAllPackages: lương cơ bản / phụ cấp tháng tách riêng, lương đóng BHXH, số khoản,
--      căn cứ HĐ / phụ lục, quyết định, người duyệt (nhánh không có quyền xem lương trả đủ cột rỗng).
--   3. sp_Hrm_EmploymentEvent_GetAll: phòng ban, chức danh, tên người ghi nhận, loại / trạng thái / tóm tắt quyết định.
--   Bộ lọc và thứ tự giữ nguyên.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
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
        c.CreatedAtUtc,
        -- Bổ sung cột lưới (18/11/2026)
        e.JobTitle,
        br.Name AS BranchName,
        CAST(CASE WHEN c.DocumentId IS NULL THEN 0 ELSE 1 END AS BIT) AS HasSignedFile,
        act.DecisionNumber,
        dt.Name AS DecisionTypeName,
        (SELECT TOP 1 a.AmendmentNumber FROM Hrm_ContractAmendments a WHERE a.ContractId = c.Id AND a.Status <> N'Cancelled'
          ORDER BY a.EffectiveFrom DESC, a.CreatedAtUtc DESC) AS LatestAmendmentNumber,
        (SELECT TOP 1 a.EffectiveFrom FROM Hrm_ContractAmendments a WHERE a.ContractId = c.Id AND a.Status <> N'Cancelled'
          ORDER BY a.EffectiveFrom DESC, a.CreatedAtUtc DESC) AS LatestAmendmentFrom,
        c.UpdatedAtUtc
    FROM Hrm_EmploymentContracts c
    INNER JOIN Hrm_Employments emp ON c.EmploymentId = emp.Id
    INNER JOIN Hrm_Employees e ON emp.EmployeeId = e.Id
    INNER JOIN Party_Persons p ON e.PartyId = p.PartyId
    INNER JOIN Org_LegalEntities le ON emp.LegalEntityId = le.Id
    LEFT JOIN Org_Branches br ON br.Id = e.BranchId
    LEFT JOIN Hrm_HrActions act ON act.Id = c.HrActionId
    LEFT JOIN Hrm_DecisionTypes dt ON dt.Id = act.DecisionTypeId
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

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Compensation_GetAllPackages]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @CanViewCompensation BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    IF @CanViewCompensation = 0
    BEGIN
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS Id,
            CAST(NULL AS UNIQUEIDENTIFIER) AS EmploymentId,
            CAST(NULL AS UNIQUEIDENTIFIER) AS EmployeeId,
            CAST(NULL AS NVARCHAR(50)) AS EmployeeCode,
            CAST(NULL AS NVARCHAR(150)) AS EmployeeFullName,
            CAST(NULL AS NVARCHAR(200)) AS LegalEntityName,
            CAST(NULL AS NVARCHAR(100)) AS Department,
            CAST(NULL AS NVARCHAR(100)) AS PackageName,
            CAST(NULL AS NVARCHAR(10)) AS Currency,
            CAST(NULL AS DATE) AS EffectiveFrom,
            CAST(NULL AS DATE) AS EffectiveTo,
            CAST(NULL AS NVARCHAR(50)) AS Status,
            CAST(NULL AS DATETIME2) AS ApprovalDate,
            CAST(NULL AS NVARCHAR(500)) AS ChangeReason,
            CAST(NULL AS DECIMAL(18,2)) AS TotalGrossAmount,
            CAST(NULL AS DATETIME2) AS CreatedAtUtc,
            CAST(NULL AS NVARCHAR(200)) AS JobTitle,
            CAST(NULL AS DECIMAL(18,2)) AS BaseSalary,
            CAST(NULL AS DECIMAL(18,2)) AS MonthlyAllowance,
            CAST(NULL AS DECIMAL(18,2)) AS InsuranceSalary,
            CAST(NULL AS BIT) AS InsuranceSalaryOverridden,
            CAST(NULL AS INT) AS ComponentCount,
            CAST(NULL AS NVARCHAR(200)) AS SourceContractNumber,
            CAST(NULL AS NVARCHAR(100)) AS SourceAmendmentNumber,
            CAST(NULL AS NVARCHAR(100)) AS DecisionNumber,
            CAST(NULL AS NVARCHAR(200)) AS DecisionTypeName,
            CAST(NULL AS NVARCHAR(200)) AS ApprovedByName;
        RETURN;
    END

    SELECT
        cp.Id,
        cp.EmploymentId,
        e.Id AS EmployeeId,
        e.EmployeeCode,
        p.LastName + ' ' + p.FirstName AS EmployeeFullName,
        le.Name AS LegalEntityName,
        e.Department,
        cp.PackageName,
        cp.Currency,
        cp.EffectiveFrom,
        cp.EffectiveTo,
        cp.Status,
        cp.ApprovalDate,
        cp.ChangeReason,
        (SELECT ISNULL(SUM(cc.Amount), 0) FROM Hrm_CompensationComponents cc WHERE cc.PackageId = cp.Id) AS TotalGrossAmount,
        cp.CreatedAtUtc,
        -- Bổ sung cột lưới (18/11/2026): tách lương cơ bản / phụ cấp tháng, lương BHXH, căn cứ HĐ / phụ lục, quyết định
        e.JobTitle,
        (SELECT ISNULL(SUM(cc.Amount), 0) FROM Hrm_CompensationComponents cc WHERE cc.PackageId = cp.Id AND cc.ComponentType = N'BaseSalary') AS BaseSalary,
        (SELECT ISNULL(SUM(cc.Amount), 0) FROM Hrm_CompensationComponents cc WHERE cc.PackageId = cp.Id AND cc.ComponentType <> N'BaseSalary'
            AND (cc.Frequency IS NULL OR cc.Frequency = N'Monthly')) AS MonthlyAllowance,
        cp.InsuranceSalary,
        cp.InsuranceSalaryOverridden,
        (SELECT COUNT(1) FROM Hrm_CompensationComponents cc WHERE cc.PackageId = cp.Id) AS ComponentCount,
        sc.ContractNumber AS SourceContractNumber,
        sa.AmendmentNumber AS SourceAmendmentNumber,
        act.DecisionNumber,
        dt.Name AS DecisionTypeName,
        apr.FullName AS ApprovedByName
    FROM Hrm_CompensationPackages cp
    INNER JOIN Hrm_Employments emp ON cp.EmploymentId = emp.Id
    INNER JOIN Hrm_Employees e ON emp.EmployeeId = e.Id
    INNER JOIN Party_Persons p ON e.PartyId = p.PartyId
    INNER JOIN Org_LegalEntities le ON emp.LegalEntityId = le.Id
    LEFT JOIN Hrm_EmploymentContracts sc ON sc.Id = cp.SourceContractId
    LEFT JOIN Hrm_ContractAmendments sa ON sa.Id = cp.SourceAmendmentId
    LEFT JOIN Hrm_HrActions act ON act.Id = cp.HrActionId
    LEFT JOIN Hrm_DecisionTypes dt ON dt.Id = act.DecisionTypeId
    LEFT JOIN Identity_Users apr ON apr.Id = cp.ApprovedByUserId
    WHERE (@LegalEntityId IS NULL OR emp.LegalEntityId = @LegalEntityId)
    ORDER BY cp.EffectiveFrom DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_EmploymentEvent_GetAll]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EventCode NVARCHAR(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP 200
        ev.Id,
        ev.EmploymentId,
        e.Id AS EmployeeId,
        e.EmployeeCode,
        p.LastName + ' ' + p.FirstName AS EmployeeFullName,
        le.Name AS LegalEntityName,
        ev.EventCode,
        ev.EffectiveDate,
        ev.DecisionNumber,
        ev.Reason,
        u.Username AS ActorUsername,
        ev.CreatedAtUtc,
        -- Bổ sung cột lưới (18/11/2026)
        e.Department,
        e.JobTitle,
        u.FullName AS ActorFullName,
        dt.Name AS DecisionTypeName,
        act.Status AS ActionStatus,
        act.Summary AS ActionSummary
    FROM Hrm_EmploymentEvents ev
    INNER JOIN Hrm_Employments emp ON ev.EmploymentId = emp.Id
    INNER JOIN Hrm_Employees e ON emp.EmployeeId = e.Id
    INNER JOIN Party_Persons p ON e.PartyId = p.PartyId
    INNER JOIN Org_LegalEntities le ON emp.LegalEntityId = le.Id
    LEFT JOIN Identity_Users u ON ev.ActorUserId = u.Id
    LEFT JOIN Hrm_HrActions act ON act.Id = ev.HrActionId
    LEFT JOIN Hrm_DecisionTypes dt ON dt.Id = act.DecisionTypeId
    WHERE (@LegalEntityId IS NULL OR emp.LegalEntityId = @LegalEntityId)
      AND (@EventCode IS NULL OR ev.EventCode = @EventCode)
    ORDER BY ev.EffectiveDate DESC, ev.CreatedAtUtc DESC;
END;
GO

PRINT '--- Migration 20261118_0055 completed ---';
GO
