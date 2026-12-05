-- =========================================================================
-- MIGRATION: 20261205_0118_TaLogGetPaged.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T05 — màn "Log chấm công", tab "Log chấm công")
-- Mô tả: sp_Ta_Log_GetPaged — danh sách log chấm công (Ta_AttendanceLogs), mỗi dòng một log, KỂ CẢ log đã hủy
--        (Status = 'Voided' kèm lý do, người hủy, thời điểm hủy): log không bao giờ bị sửa hay xóa.
-- Lọc: pháp nhân, nhân viên, khoảng ngày của giờ log (tính cả hai đầu, trọn ngày "đến"), nguồn, trạng thái,
--        ngoài vùng (1 = chỉ ngoài vùng, 0 = chỉ trong vùng, NULL = tất cả).
-- Phạm vi: FAIL-CLOSED — chỉ log có [LegalEntityId] thuộc pháp nhân mà user có quyền ta.log.view (fn_Ta_CanSee);
--        không có user, user bị khóa hoặc không được cấp quyền => không dòng nào, @TotalCount = 0.
--        Xét theo pháp nhân GHI TRÊN LOG (không theo pháp nhân hiện tại của nhân viên).
-- Sắp xếp: whitelist bằng CASE (LogTime, EmployeeCode, EmployeeName, LegalEntityName, Source, Status, CreatedAtUtc);
--        cột lạ / bỏ trống => giờ log mới nhất trước. Luôn có [LogTime] DESC, [Id] làm khóa phụ để các trang không xáo trộn.
-- Hiệu năng: tập pháp nhân được xem tính một lần; đếm và lấy trang dùng chung điều kiện lọc trên index
--        IX_Ta_AttendanceLogs_LegalEntityTime / _EmployeeTime; OPTION (RECOMPILE) vì bộ lọc đều tùy chọn.
-- Phụ thuộc: 20261204_0098 (Ta_AttendanceLogs, Ta_Devices), 20261204_0100 (fn_Ta_CanSee).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng, không seed dữ liệu.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Log_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @Source NVARCHAR(20) = NULL,
    @Status NVARCHAR(10) = NULL,
    @IsOutOfZone BIT = NULL,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @Source = NULLIF(LTRIM(RTRIM(@Source)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    -- Sắp xếp theo whitelist (không ghép chuỗi SQL); cột lạ / bỏ trống → thứ tự mặc định.
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;
    -- Giờ log là giờ địa phương tới phút: [từ 00:00 ngày đầu, trước 00:00 của ngày sau ngày cuối).
    DECLARE @FromTime DATETIME2(0) = CAST(@FromDate AS DATETIME2(0));
    DECLARE @ToTimeExclusive DATETIME2(0) = DATEADD(DAY, 1, CAST(@ToDate AS DATETIME2(0)));

    -- Pháp nhân user được xem log (đã gồm bộ lọc pháp nhân nếu có) — rỗng thì không có dòng nào.
    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT @Allowed ([LegalEntityId])
    SELECT le.[Id]
    FROM [dbo].[Org_LegalEntities] le
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.log.view', le.[Id]) v
    WHERE @LegalEntityId IS NULL OR le.[Id] = @LegalEntityId;

    -- Điều kiện lọc bên dưới phải GIỐNG HỆT ở câu lấy trang.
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
    WHERE l.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a)
      AND (@EmployeeId IS NULL OR l.[EmployeeId] = @EmployeeId)
      AND (@FromTime IS NULL OR l.[LogTime] >= @FromTime)
      AND (@ToTimeExclusive IS NULL OR l.[LogTime] < @ToTimeExclusive)
      AND (@Source IS NULL OR l.[Source] = @Source)
      AND (@Status IS NULL OR l.[Status] = @Status)
      AND (@IsOutOfZone IS NULL OR l.[IsOutOfZone] = @IsOutOfZone)
    ORDER BY
        CASE WHEN @SortBy = N'LogTime' AND @Dir = N'ASC' THEN l.[LogTime] END ASC,
        CASE WHEN @SortBy = N'LogTime' AND @Dir = N'DESC' THEN l.[LogTime] END DESC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN e.[EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN e.[EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) END DESC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN le.[Name] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN le.[Name] END DESC,
        CASE WHEN @SortBy = N'Source' AND @Dir = N'ASC' THEN l.[Source] END ASC,
        CASE WHEN @SortBy = N'Source' AND @Dir = N'DESC' THEN l.[Source] END DESC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'ASC' THEN l.[Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'DESC' THEN l.[Status] END DESC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @Dir = N'ASC' THEN l.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = N'CreatedAtUtc' AND @Dir = N'DESC' THEN l.[CreatedAtUtc] END DESC,
        l.[LogTime] DESC, l.[Id] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY
    OPTION (RECOMPILE);
END;
GO

PRINT '--- Migration 20261205_0118 completed ---';
GO
