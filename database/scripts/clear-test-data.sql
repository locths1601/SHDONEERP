/* =====================================================================
   SHD OneERP — CLEAR TEST / TRANSACTIONAL DATA (DEV/QA ONLY)
   ---------------------------------------------------------------------
   Mục đích: xoá toàn bộ dữ liệu nghiệp vụ phát sinh khi kiểm thử để test
   lại từ đầu, GIỮ NGUYÊN cấu hình & seed hệ thống:
     - Migration history, Identity_Permissions, nhóm ADMINISTRATORS, user admin
     - Org_LegalEntities, Org_Units, Org_UnitHierarchyHistory (seed DEMO)
     - Danh mục HRM (loại HĐ, ngạch/bậc, vị trí, lý do nghỉ...), Hrm_OrgUnitPositions
     - System_* (module, feature, master data, geography units, form definitions)
     - Wf_Definitions, Std_ChecklistTemplate*, Task_RelationEntityTypes,
       Party_DuplicateRules, Crm_LostReasons, Hrm_EmployeeCodeRules
   KHÔNG phải migration — không chạy trên môi trường dùng chung/production.
   Cách chạy:
     sqlcmd -S localhost -U sa -P <pwd> -C -I -d ShdOneErpDb -i database/scripts/clear-test-data.sql
   ===================================================================== */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'ShdOneErpDb'
BEGIN
    RAISERROR(N'clear-test-data.sql chỉ chạy trên DB ShdOneErpDb (dev).', 16, 1);
    RETURN;
END;

DECLARE @AdminUserId UNIQUEIDENTIFIER =
    (SELECT TOP 1 Id FROM dbo.Identity_Users WHERE UserName = N'admin');
DECLARE @AdminGroupId UNIQUEIDENTIFIER =
    (SELECT TOP 1 Id FROM dbo.Identity_UserGroups WHERE Code = N'ADMINISTRATORS');

IF @AdminUserId IS NULL OR @AdminGroupId IS NULL
BEGIN
    RAISERROR(N'Không tìm thấy user admin / nhóm ADMINISTRATORS — dừng để tránh khoá hệ thống.', 16, 1);
    RETURN;
END;

DECLARE @ClearTables TABLE (Seq INT IDENTITY(1,1), Name SYSNAME);
INSERT INTO @ClearTables (Name) VALUES
 -- Task
 (N'Task_TaskWorkLogs'),(N'Task_TaskHistories'),(N'Task_TaskRelations'),(N'Task_RecurrenceRelations'),
 (N'Task_Recurrences'),(N'Task_Tasks'),(N'Task_ReviewRules'),
 -- Student / Admission / Commercial / CRM transactional
 (N'Std_StudentChecklistItems'),(N'Std_StudentChecklists'),(N'Std_StudentDocuments'),(N'Std_StudentSponsorshipFiles'),
 (N'Std_StudentFamilyIncomePeriods'),(N'Std_StudentFamilyMembers'),(N'Std_StudentAcademicResults'),
 (N'Std_StudentAddresses'),(N'Std_StudentSchoolInvoices'),(N'Std_StudentDossierMilestoneHistory'),
 (N'Std_StudentProfiles'),(N'Std_UserWorkspaceViews'),
 (N'Adm_ApplicationDocumentLinks'),(N'Adm_ChecklistItems'),(N'Adm_StudentApplications'),
 (N'Com_PaymentSchedules'),(N'Com_ServiceObligations'),(N'Com_ContractAddenda'),(N'Com_ContractItems'),(N'Com_Contracts'),
 (N'Com_QuotationItems'),(N'Com_Quotations'),
 (N'Crm_LeadTouchpoints'),(N'Crm_ConsultationLogs'),(N'Crm_Opportunities'),(N'Crm_Leads'),
 -- HRM transactional
 (N'Hrm_CompensationComponents'),(N'Hrm_CompensationPackages'),(N'Hrm_ContractAmendments'),(N'Hrm_EmploymentContracts'),
 (N'Hrm_KpiCommitments'),(N'Hrm_HrActions'),(N'Hrm_EmploymentEvents'),(N'Hrm_WorkAssignments'),(N'Hrm_Employments'),
 (N'Hrm_EmployeeFieldChanges'),(N'Hrm_EmployeeAddresses'),(N'Hrm_EmployeeDependents'),(N'Hrm_EmployeeEducations'),
 (N'Hrm_OnboardingDrafts'),(N'Hrm_Employees'),
 (N'Hrm_EmployeeCodeSequences'),(N'Hrm_DocumentNumberSequences'),(N'Hrm_DecisionNumberSequences'),
 -- Party
 (N'Party_DuplicateDecisions'),(N'Party_PartyRelationships'),(N'Party_PartyContactMethods'),(N'Party_PartyIdentifications'),
 (N'Party_PartyRoles'),(N'Party_Persons'),(N'Party_OrganizationParties'),(N'Party_Parties'),
 -- Platform transactional
 (N'Doc_Documents'),(N'Wf_History'),(N'Wf_Instances'),(N'System_OutboxMessages'),
 (N'System_FormCollectionCellValues'),(N'System_FormCollectionRows'),(N'System_FormFieldValues'),
 (N'System_GeographyImportRows'),(N'System_GeographyImportBatches'),
 (N'Identity_RefreshTokens'),(N'Audit_SystemLogs');

-- Chỉ xử lý bảng thực sự tồn tại
DELETE c FROM @ClearTables c WHERE OBJECT_ID(N'dbo.' + c.Name, N'U') IS NULL;

DECLARE @sql NVARCHAR(MAX) = N'';

BEGIN TRAN;

    -- 1) Tắt FK trên toàn DB (tránh phụ thuộc vòng: Doc <-> Std/Hrm, self-ref)
    SELECT @sql = STRING_AGG(CONVERT(NVARCHAR(MAX), N'ALTER TABLE ' + QUOTENAME(s.name) + N'.' + QUOTENAME(t.name) + N' NOCHECK CONSTRAINT ALL;'), CHAR(10))
    FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id;
    EXEC sys.sp_executesql @sql;

    -- 2) Xoá dữ liệu nghiệp vụ (từng bảng một)
    DECLARE @name SYSNAME;
    DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT Name FROM @ClearTables ORDER BY Seq;
    OPEN cur;
    FETCH NEXT FROM cur INTO @name;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        SET @sql = N'DELETE FROM dbo.' + QUOTENAME(@name) + N';';
        EXEC sys.sp_executesql @sql;
        FETCH NEXT FROM cur INTO @name;
    END;
    CLOSE cur; DEALLOCATE cur;

    -- 3) Identity: chỉ giữ admin + nhóm ADMINISTRATORS
    DELETE FROM dbo.Identity_UserGroupMembers WHERE UserId <> @AdminUserId OR UserGroupId <> @AdminGroupId;
    DELETE FROM dbo.Identity_UserGroupPermissions WHERE UserGroupId <> @AdminGroupId;
    DELETE FROM dbo.Identity_UserGroups WHERE Id <> @AdminGroupId;
    DELETE FROM dbo.Identity_Users WHERE Id <> @AdminUserId;
    UPDATE dbo.Org_UnitHierarchyHistory SET ActorUserId = @AdminUserId WHERE ActorUserId IS NOT NULL AND ActorUserId <> @AdminUserId;

    -- 3b) Dữ liệu cấu hình do bộ test E2E tự sinh (mã E2E*/S4*), không phải seed migration:
    --     cây địa lý thử nghiệm + nhóm danh mục rác 'A1' (không được biểu mẫu nào tham chiếu).
    UPDATE dbo.Std_StudentAddresses SET ProvinceUnitId = NULL, WardUnitId = NULL
     WHERE ProvinceUnitId IN (SELECT Id FROM dbo.System_GeographyUnits WHERE Code LIKE N'E2E%' OR Code LIKE N'S4%')
        OR WardUnitId IN (SELECT Id FROM dbo.System_GeographyUnits WHERE Code LIKE N'E2E%' OR Code LIKE N'S4%');
    DELETE v FROM dbo.System_GeographyUnitVersions v
      JOIN dbo.System_GeographyUnits u ON u.Id = v.UnitId WHERE u.Code LIKE N'E2E%' OR u.Code LIKE N'S4%';
    DELETE FROM dbo.System_GeographyUnits WHERE Code LIKE N'E2E%' OR Code LIKE N'S4%';
    DELETE FROM dbo.System_GeographySources WHERE Code LIKE N'E2E%' OR Code LIKE N'S4%';
    -- KHÔNG xoá loại đơn vị CTRY/PROV/WARD: nghiệp vụ học viên dùng cố định mã PROV/WARD
    -- (StudentDirectoryWriteService, StudentGeographySelect). Chỉ xoá loại thử nghiệm S4*.
    DELETE FROM dbo.System_GeographyUnitTypes
     WHERE Code LIKE N'S4%'
       AND NOT EXISTS (SELECT 1 FROM dbo.System_GeographyUnits u WHERE u.UnitTypeId = dbo.System_GeographyUnitTypes.Id);
    DELETE c FROM dbo.System_MasterDataCatalogs c
     WHERE c.Code = N'A1'
       AND NOT EXISTS (SELECT 1 FROM dbo.System_MasterDataItems i WHERE i.CatalogId = c.Id)
       AND NOT EXISTS (SELECT 1 FROM dbo.System_FormFields f WHERE f.CatalogId = c.Id)
       AND NOT EXISTS (SELECT 1 FROM dbo.System_FormRepeatableColumns r WHERE r.CatalogId = c.Id);

    -- 4) Bật lại FK WITH CHECK — fail (rollback) nếu còn bản ghi mồ côi
    SET @sql = N'';
    SELECT @sql = STRING_AGG(CONVERT(NVARCHAR(MAX), N'ALTER TABLE ' + QUOTENAME(s.name) + N'.' + QUOTENAME(t.name) + N' WITH CHECK CHECK CONSTRAINT ALL;'), CHAR(10))
    FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id;
    EXEC sys.sp_executesql @sql;

COMMIT TRAN;

PRINT N'Đã clear dữ liệu test. Giữ lại user admin và nhóm ADMINISTRATORS.';
