-- =========================================================================
-- MIGRATION: 20261207_0190_TaScheduleGridPatternList.sql
-- Module: TA — Chấm công & Nghỉ phép (sửa ca trực tiếp trên Bảng phân ca)
-- Thiết kế: docs/superpowers/specs/2026-12-07-ta-roster-inline-edit-design.md (§Quyền)
-- Mô tả: sp_Ta_Schedule_GridPattern_GetList — danh mục mẫu ngày cho lưới sửa của Bảng phân ca
--        (GET api/v1/ta/schedule/daily-overrides/grid/patterns).
--        Y hệt sp_Ta_Schedule_ImportPattern_GetList (migration 0107) nhưng lọc theo quyền ta.schedule.edit:
--          - mẫu riêng của pháp nhân mà người gọi có quyền ta.schedule.edit;
--          - mẫu dùng chung (LegalEntityId NULL), chỉ khi người gọi có quyền ta.schedule.edit ở ít nhất một pháp nhân.
--        "Giờ ca" chỉ tính period không phải OT, như sp_Ta_Setup_DailyPattern_GetList (migration 0101).
-- Vì sao cần SP riêng: sửa trên lưới là SỬA (ta.schedule.edit), không phải NHẬP; quyền .import là quyền độc lập
--        (rule 40) nên người chỉ có ta.schedule.import không được nhận danh mục qua đường sửa, và ngược lại.
-- Phạm vi: @CurrentUserId NULL / user Inactive / không có quyền sửa → không trả dòng nào (fail-closed).
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098 (Ta_DailyPatterns, Ta_Shifts, Ta_ShiftPeriods), 0099 (quyền ta.schedule.edit).
-- Safety: Idempotent (CREATE OR ALTER), chỉ đọc, không đổi schema, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261207_0190: TA schedule grid pattern list ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_GridPattern_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Pháp nhân người gọi được sửa đổi ca (rỗng khi không đăng nhập / tài khoản ngừng / không có quyền).
    DECLARE @Allowed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT @Allowed ([LegalEntityId])
    SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.schedule.edit') s;

    -- Không có quyền sửa ở pháp nhân nào thì không trả cả mẫu dùng chung (EXISTS bên dưới).
    SELECT t.[Id], t.[LegalEntityId], le.[Name] AS [LegalEntityName], t.[Code], t.[Name],
           s.[Code] AS [ShiftCode], s.[Name] AS [ShiftName],
           rng.[StartOffsetMinutes], rng.[EndOffsetMinutes]
    FROM [dbo].[Ta_DailyPatterns] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Ta_Shifts] s ON s.[Id] = t.[ShiftId]
    OUTER APPLY (SELECT ISNULL(MIN(CASE WHEN p.[OtIndex] = 0 THEN p.[StartOffsetMinutes] END), MIN(p.[StartOffsetMinutes])) AS [StartOffsetMinutes],
                        ISNULL(MAX(CASE WHEN p.[OtIndex] = 0 THEN p.[EndOffsetMinutes] END), MAX(p.[EndOffsetMinutes])) AS [EndOffsetMinutes]
                 FROM [dbo].[Ta_ShiftPeriods] p WHERE p.[ShiftId] = t.[ShiftId]) rng
    WHERE t.[IsActive] = 1
      AND EXISTS (SELECT 1 FROM @Allowed)
      AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] IN (SELECT a.[LegalEntityId] FROM @Allowed a))
    ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 0 ELSE 1 END, le.[Name], t.[Code], t.[Id];
END;
GO

PRINT '--- Migration 20261207_0190 hoàn tất ---';
GO
