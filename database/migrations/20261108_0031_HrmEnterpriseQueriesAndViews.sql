-- ============================================================================
-- Migration: 20261108_0031_HrmEnterpriseQueriesAndViews.sql
-- Description: Stored Procedures truy vấn toàn diện cho các phân hệ HRM:
--              Hợp đồng toàn doanh nghiệp, Lương/Đãi ngộ và Sổ cái biến động.
-- ============================================================================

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
            CAST(NULL AS DATETIME2) AS CreatedAtUtc;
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
        cp.CreatedAtUtc
    FROM Hrm_CompensationPackages cp
    INNER JOIN Hrm_Employments emp ON cp.EmploymentId = emp.Id
    INNER JOIN Hrm_Employees e ON emp.EmployeeId = e.Id
    INNER JOIN Party_Persons p ON e.PartyId = p.PartyId
    INNER JOIN Org_LegalEntities le ON emp.LegalEntityId = le.Id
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
        ev.CreatedAtUtc
    FROM Hrm_EmploymentEvents ev
    INNER JOIN Hrm_Employments emp ON ev.EmploymentId = emp.Id
    INNER JOIN Hrm_Employees e ON emp.EmployeeId = e.Id
    INNER JOIN Party_Persons p ON e.PartyId = p.PartyId
    INNER JOIN Org_LegalEntities le ON emp.LegalEntityId = le.Id
    LEFT JOIN Identity_Users u ON ev.ActorUserId = u.Id
    WHERE (@LegalEntityId IS NULL OR emp.LegalEntityId = @LegalEntityId)
      AND (@EventCode IS NULL OR ev.EventCode = @EventCode)
    ORDER BY ev.EffectiveDate DESC, ev.CreatedAtUtc DESC;
END;
GO
