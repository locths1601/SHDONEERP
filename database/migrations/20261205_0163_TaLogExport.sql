-- =========================================================================
-- MIGRATION: 20261205_0163_TaLogExport.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T09 — xuất log chấm công ra Excel)
-- Mô tả: sp_Ta_Log_Export — các log chấm công (Ta_AttendanceLogs) khớp bộ lọc của danh sách log, để dựng tệp Excel.
--        Cùng cột với sp_Ta_Log_GetPaged (0118), KỂ CẢ log đã hủy, không phân trang.
-- Lọc: GIỐNG HỆT sp_Ta_Log_GetPaged — pháp nhân, nhân viên, khoảng ngày của giờ log (tính cả hai đầu, trọn ngày "đến"),
--        nguồn, trạng thái, ngoài vùng.
-- Phạm vi: FAIL-CLOSED theo quyền ta.log.export (KHÔNG phải ta.log.view — rule 40: .export là action độc lập) tại pháp nhân
--        GHI TRÊN LOG (fn_Ta_CanSee); không có user, user bị khóa hoặc không được cấp quyền => không dòng nào, @TotalCount = 0.
-- Giới hạn: @TotalCount = số log khớp bộ lọc trong phạm vi. Nếu @TotalCount > @MaxRows thì KHÔNG trả dòng nào (service báo lỗi
--        EXPORT_TOO_LARGE kèm con số), để không bao giờ xuất nửa chừng. @MaxRows NULL / < 1 => 20000.
-- Thứ tự: mã nhân viên, giờ log, [Id] (cố định — tệp dùng để đọc theo từng người).
-- Hiệu năng: tập pháp nhân tính một lần; đếm trước rồi mới đọc dòng; OPTION (RECOMPILE) vì bộ lọc đều tùy chọn.
-- Phụ thuộc: 20261204_0098 (Ta_AttendanceLogs, Ta_Devices), 20261204_0099 (mã quyền ta.log.export), 20261204_0100 (fn_Ta_CanSee).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng, không seed dữ liệu.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Log_Export]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @Source NVARCHAR(20) = NULL,
    @Status NVARCHAR(10) = NULL,
    @IsOutOfZone BIT = NULL,
    @MaxRows INT = 20000,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @MaxRows IS NULL OR @MaxRows < 1 SET @MaxRows = 20000;
    SET @Source = NULLIF(LTRIM(RTRIM(@Source)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    -- Giờ log là giờ địa phương tới phút: [từ 00:00 ngày đầu, trước 00:00 của ngày sau ngày cuối).
    DECLARE @FromTime DATETIME2(0) = CAST(@FromDate AS DATETIME2(0));
    DECLARE @ToTimeExclusive DATETIME2(0) = DATEADD(DAY, 1, CAST(@ToDate AS DATETIME2(0)));

    -- Pháp nhân user được XUẤT log (đã gồm bộ lọc pháp nhân nếu có) — rỗng thì không có dòng nào.
    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT @Allowed ([LegalEntityId])
    SELECT le.[Id]
    FROM [dbo].[Org_LegalEntities] le
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.log.export', le.[Id]) v
    WHERE @LegalEntityId IS NULL OR le.[Id] = @LegalEntityId;

    -- Điều kiện lọc bên dưới phải GIỐNG HỆT ở câu lấy dòng (và ở sp_Ta_Log_GetPaged).
    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Ta_AttendanceLogs] l
    WHERE l.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a)
      AND (@EmployeeId IS NULL OR l.[EmployeeId] = @EmployeeId)
      AND (@FromTime IS NULL OR l.[LogTime] >= @FromTime)
      AND (@ToTimeExclusive IS NULL OR l.[LogTime] < @ToTimeExclusive)
      AND (@Source IS NULL OR l.[Source] = @Source)
      AND (@Status IS NULL OR l.[Status] = @Status)
      AND (@IsOutOfZone IS NULL OR l.[IsOutOfZone] = @IsOutOfZone)
    OPTION (RECOMPILE);

    SELECT l.[Id], l.[EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           l.[LegalEntityId], le.[Name] AS [LegalEntityName],
           l.[LogTime], l.[Source], l.[DeviceId], d.[Name] AS [DeviceName], l.[IsOutOfZone],
           l.[Status], l.[VoidReason], l.[VoidedAtUtc], l.[VoidedByUserId], vu.[FullName] AS [VoidedByName],
           l.[CreatedByUserId], cu.[FullName] AS [CreatedByName], l.[CreatedAtUtc]
    FROM [dbo].[Ta_AttendanceLogs] l
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = l.[EmployeeId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = l.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Ta_Devices] d ON d.[Id] = l.[DeviceId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = l.[CreatedByUserId]
    LEFT JOIN [dbo].[Identity_Users] vu ON vu.[Id] = l.[VoidedByUserId]
    WHERE @TotalCount <= @MaxRows
      AND l.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a)
      AND (@EmployeeId IS NULL OR l.[EmployeeId] = @EmployeeId)
      AND (@FromTime IS NULL OR l.[LogTime] >= @FromTime)
      AND (@ToTimeExclusive IS NULL OR l.[LogTime] < @ToTimeExclusive)
      AND (@Source IS NULL OR l.[Source] = @Source)
      AND (@Status IS NULL OR l.[Status] = @Status)
      AND (@IsOutOfZone IS NULL OR l.[IsOutOfZone] = @IsOutOfZone)
    ORDER BY e.[EmployeeCode] ASC, l.[LogTime] ASC, l.[Id] ASC
    OPTION (RECOMPILE);
END;
GO

PRINT '--- Migration 20261205_0163 completed ---';
GO
