-- =========================================================================
-- MIGRATION: 20261204_0098_TaCoreSchema.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-0)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3; docs/10_ADR.md ADR-013 (ADR-TA-01)
-- Mô tả: Tạo schema Ta_* (chưa có Stored Procedure — engine và SP đọc làm ở TA-1..TA-5):
--   3.1 Cấu hình quy tắc : Ta_LegalEntitySettings, Ta_LogRules, Ta_LateEarlyRules, Ta_GeneralRules,
--                          Ta_OtScaleSets, Ta_OtScaleLines
--   3.2 Ca & lịch        : Ta_Shifts, Ta_ShiftPeriods, Ta_DailyPatterns, Ta_WeeklyPatterns,
--                          Ta_ScheduleAssignments, Ta_DailyOverrides
--   3.3 Log chấm công    : Ta_EmployeeTimeProfiles, Ta_Devices, Ta_CheckInLocations, Ta_LogImportBatches,
--                          Ta_AttendanceExplanations, Ta_AttendanceLogs
--   3.4 Đơn từ & quỹ     : Ta_LeaveTypes, Ta_LeaveRequests(+Intervals), Ta_LeaveEntitlements,
--                          Ta_MissionRequests(+Intervals), Ta_OtRequests, Ta_LateEarlyRequests, Ta_CompOffLedger
--   3.5 Kỳ công & KQ     : Ta_TimecardPeriods, Ta_CalcRuns, Ta_TimecardDays, Ta_TimecardDayOverrides,
--                          Ta_TimecardConfirmations, Ta_TimecardApprovals
-- Quy ước: thời gian công dùng giờ địa phương của pháp nhân (DATETIME2(0)); phút = INT; công = DECIMAL(6,3).
--          Offset period = phút tính từ 00:00 của ngày công, cho phép > 1440 (ca qua đêm).
-- Safety: Idempotent (IF OBJECT_ID ... IS NULL), không NOLOCK, không dynamic SQL, không seed dữ liệu nghiệp vụ.
--         NOT_VERIFIED: chưa chạy trên DB dùng chung.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261204_0098: TA core schema ---';
GO

-- =========================================================================
-- 3.1 CẤU HÌNH QUY TẮC
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_LogRules]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LogRules] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LogRules_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [BeforeTimeInMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LogRules_BeforeIn] DEFAULT (120),
        [AfterTimeInMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LogRules_AfterIn] DEFAULT (240),
        [BeforeTimeOutMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LogRules_BeforeOut] DEFAULT (240),
        [AfterTimeOutMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LogRules_AfterOut] DEFAULT (360),
        [RejectDuplicateWithinMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LogRules_Dup] DEFAULT (1),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_LogRules_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LogRules_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_LogRules] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LogRules_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Ta_LogRules_Code] UNIQUE ([LegalEntityId], [Code]),
        CONSTRAINT [CK_Ta_LogRules_Minutes] CHECK ([BeforeTimeInMinutes] >= 0 AND [AfterTimeInMinutes] >= 0
            AND [BeforeTimeOutMinutes] >= 0 AND [AfterTimeOutMinutes] >= 0 AND [RejectDuplicateWithinMinutes] >= 0)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_LateEarlyRules]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LateEarlyRules] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LateEarlyRules_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [AllowLateInMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LateEarlyRules_Late] DEFAULT (0),
        [AllowEarlyOutMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LateEarlyRules_Early] DEFAULT (0),
        [BasedOnShiftEndPoints] BIT NOT NULL CONSTRAINT [DF_Ta_LateEarlyRules_EndPoints] DEFAULT (1),
        [ApplyOnHoliday] BIT NOT NULL CONSTRAINT [DF_Ta_LateEarlyRules_Holiday] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_LateEarlyRules_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LateEarlyRules_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_LateEarlyRules] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LateEarlyRules_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Ta_LateEarlyRules_Code] UNIQUE ([LegalEntityId], [Code]),
        CONSTRAINT [CK_Ta_LateEarlyRules_Minutes] CHECK ([AllowLateInMinutes] >= 0 AND [AllowEarlyOutMinutes] >= 0)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_GeneralRules]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_GeneralRules] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_GeneralRules_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        -- Làm tròn giờ công chuẩn (0 = ceiling, 1 = round, 2 = floor)
        [WorkingRoundingMinutes] INT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_WRMin] DEFAULT (0),
        [WorkingRoundingFormula] TINYINT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_WRF] DEFAULT (1),
        -- Làm tròn công
        [CardCountDecimals] TINYINT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_CCDec] DEFAULT (2),
        [CardCountRoundingFormula] TINYINT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_CCF] DEFAULT (1),
        [HalfCardCountRounding] BIT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_Half] DEFAULT (0),
        -- OT
        [OtMinimumMinutes] INT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_OtMin] DEFAULT (0),
        [OtBlockMinutes] INT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_OtBlock] DEFAULT (0),
        [OtRoundingFormula] TINYINT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_OtF] DEFAULT (2),
        -- Quy công (spec §3.1.1)
        [CardCountMode] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_GeneralRules_Mode] DEFAULT (N'Ratio'),
        [CardCountThresholdsJson] NVARCHAR(2000) NULL,
        [CardCountIfMissingLog] DECIMAL(6,3) NULL,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_GeneralRules_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_GeneralRules_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_GeneralRules] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_GeneralRules_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Ta_GeneralRules_Code] UNIQUE ([LegalEntityId], [Code]),
        CONSTRAINT [CK_Ta_GeneralRules_Formulas] CHECK ([WorkingRoundingFormula] IN (0, 1, 2) AND [CardCountRoundingFormula] IN (0, 1, 2)
            AND [OtRoundingFormula] IN (0, 1, 2) AND [CardCountDecimals] BETWEEN 0 AND 3),
        CONSTRAINT [CK_Ta_GeneralRules_Minutes] CHECK ([WorkingRoundingMinutes] >= 0 AND [OtMinimumMinutes] >= 0 AND [OtBlockMinutes] >= 0),
        CONSTRAINT [CK_Ta_GeneralRules_Mode] CHECK ([CardCountMode] IN (N'Ratio', N'HalfStep', N'Threshold', N'PresenceFixed')),
        CONSTRAINT [CK_Ta_GeneralRules_ThresholdJson] CHECK ([CardCountThresholdsJson] IS NULL OR ISJSON([CardCountThresholdsJson]) = 1),
        CONSTRAINT [CK_Ta_GeneralRules_ThresholdRequired] CHECK ([CardCountMode] <> N'Threshold' OR [CardCountThresholdsJson] IS NOT NULL)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_OtScaleSets]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_OtScaleSets] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_OtScaleSets_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_OtScaleSets_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_OtScaleSets_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_OtScaleSets] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_OtScaleSets_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Ta_OtScaleSets_Code] UNIQUE ([LegalEntityId], [Code])
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_OtScaleLines]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_OtScaleLines] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_OtScaleLines_Id] DEFAULT NEWSEQUENTIALID(),
        [OtScaleSetId] UNIQUEIDENTIFIER NOT NULL,
        [OtIndex] TINYINT NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [DayType] NVARCHAR(20) NOT NULL,
        [IsNight] BIT NOT NULL CONSTRAINT [DF_Ta_OtScaleLines_IsNight] DEFAULT (0),
        [RatePercent] DECIMAL(7,2) NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_OtScaleLines_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ta_OtScaleLines] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_OtScaleLines_Set] FOREIGN KEY ([OtScaleSetId]) REFERENCES [dbo].[Ta_OtScaleSets] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_Ta_OtScaleLines_Index] UNIQUE ([OtScaleSetId], [OtIndex]),
        CONSTRAINT [UQ_Ta_OtScaleLines_DayNight] UNIQUE ([OtScaleSetId], [DayType], [IsNight]),
        CONSTRAINT [CK_Ta_OtScaleLines_Index] CHECK ([OtIndex] BETWEEN 1 AND 10),
        CONSTRAINT [CK_Ta_OtScaleLines_DayType] CHECK ([DayType] IN (N'Workday', N'Weekend', N'Holiday')),
        CONSTRAINT [CK_Ta_OtScaleLines_Rate] CHECK ([RatePercent] > 0)
    );
END;
GO

-- =========================================================================
-- 3.2 CA & LỊCH
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_Shifts]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_Shifts] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_Shifts_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Description] NVARCHAR(500) NULL,
        [ShiftCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_Shifts_CardCount] DEFAULT (1),
        [TheoryNonOtMinutes] INT NOT NULL CONSTRAINT [DF_Ta_Shifts_TheoryNonOt] DEFAULT (0),
        [LogRuleId] UNIQUEIDENTIFIER NULL,
        [LateEarlyRuleId] UNIQUEIDENTIFIER NULL,
        [GeneralRuleId] UNIQUEIDENTIFIER NULL,
        [OtScaleSetId] UNIQUEIDENTIFIER NULL,
        [IsAttendanceExempt] BIT NOT NULL CONSTRAINT [DF_Ta_Shifts_Exempt] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_Shifts_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_Shifts_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_Shifts] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_Shifts_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_Shifts_LogRule] FOREIGN KEY ([LogRuleId]) REFERENCES [dbo].[Ta_LogRules] ([Id]),
        CONSTRAINT [FK_Ta_Shifts_LateEarlyRule] FOREIGN KEY ([LateEarlyRuleId]) REFERENCES [dbo].[Ta_LateEarlyRules] ([Id]),
        CONSTRAINT [FK_Ta_Shifts_GeneralRule] FOREIGN KEY ([GeneralRuleId]) REFERENCES [dbo].[Ta_GeneralRules] ([Id]),
        CONSTRAINT [FK_Ta_Shifts_OtScaleSet] FOREIGN KEY ([OtScaleSetId]) REFERENCES [dbo].[Ta_OtScaleSets] ([Id]),
        CONSTRAINT [UQ_Ta_Shifts_Code] UNIQUE ([LegalEntityId], [Code]),
        CONSTRAINT [CK_Ta_Shifts_CardCount] CHECK ([ShiftCardCount] >= 0 AND [ShiftCardCount] <= 3),
        CONSTRAINT [CK_Ta_Shifts_TheoryNonOt] CHECK ([TheoryNonOtMinutes] >= 0)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_ShiftPeriods]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_ShiftPeriods] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_ShiftPeriods_Id] DEFAULT NEWSEQUENTIALID(),
        [ShiftId] UNIQUEIDENTIFIER NOT NULL,
        [Seq] TINYINT NOT NULL,
        [StartOffsetMinutes] INT NOT NULL,
        [EndOffsetMinutes] INT NOT NULL,
        [IsWorking] BIT NOT NULL,
        [UseForCardCount] BIT NOT NULL,
        [IsRequired] BIT NOT NULL,
        [OtIndex] TINYINT NOT NULL CONSTRAINT [DF_Ta_ShiftPeriods_OtIndex] DEFAULT (0),
        [AutoApproveOt] BIT NOT NULL CONSTRAINT [DF_Ta_ShiftPeriods_AutoOt] DEFAULT (0),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_ShiftPeriods_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ta_ShiftPeriods] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_ShiftPeriods_Shift] FOREIGN KEY ([ShiftId]) REFERENCES [dbo].[Ta_Shifts] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_Ta_ShiftPeriods_Seq] UNIQUE ([ShiftId], [Seq]),
        CONSTRAINT [CK_Ta_ShiftPeriods_Range] CHECK ([StartOffsetMinutes] >= 0 AND [EndOffsetMinutes] > [StartOffsetMinutes]
            AND [EndOffsetMinutes] <= 2880),
        CONSTRAINT [CK_Ta_ShiftPeriods_OtIndex] CHECK ([OtIndex] BETWEEN 0 AND 10),
        -- Period nghỉ (IsWorking = 0) không mang OT; OT trưa phải khai báo là period làm việc có OtIndex > 0 (spec §3.2)
        CONSTRAINT [CK_Ta_ShiftPeriods_BreakNoOt] CHECK ([IsWorking] = 1 OR [OtIndex] = 0)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_DailyPatterns]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_DailyPatterns] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_DailyPatterns_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [ShiftId] UNIQUEIDENTIFIER NULL,          -- NULL = ngày off
        [RequiredOneShift] BIT NOT NULL CONSTRAINT [DF_Ta_DailyPatterns_Required] DEFAULT (1),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_DailyPatterns_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_DailyPatterns_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_DailyPatterns] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_DailyPatterns_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_DailyPatterns_Shift] FOREIGN KEY ([ShiftId]) REFERENCES [dbo].[Ta_Shifts] ([Id]),
        CONSTRAINT [UQ_Ta_DailyPatterns_Code] UNIQUE ([LegalEntityId], [Code])
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_WeeklyPatterns]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_WeeklyPatterns] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_WeeklyPatterns_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [MonPatternId] UNIQUEIDENTIFIER NOT NULL,
        [TuePatternId] UNIQUEIDENTIFIER NOT NULL,
        [WedPatternId] UNIQUEIDENTIFIER NOT NULL,
        [ThuPatternId] UNIQUEIDENTIFIER NOT NULL,
        [FriPatternId] UNIQUEIDENTIFIER NOT NULL,
        [SatPatternId] UNIQUEIDENTIFIER NOT NULL,
        [SunPatternId] UNIQUEIDENTIFIER NOT NULL,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_WeeklyPatterns_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_WeeklyPatterns_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_WeeklyPatterns] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_Mon] FOREIGN KEY ([MonPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_Tue] FOREIGN KEY ([TuePatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_Wed] FOREIGN KEY ([WedPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_Thu] FOREIGN KEY ([ThuPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_Fri] FOREIGN KEY ([FriPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_Sat] FOREIGN KEY ([SatPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_WeeklyPatterns_Sun] FOREIGN KEY ([SunPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [UQ_Ta_WeeklyPatterns_Code] UNIQUE ([LegalEntityId], [Code])
    );
END;
GO

-- Thứ tự resolve (spec §4.1, TA-DEC-01): DailyOverride > Employee > OrgUnit > Branch > LegalEntity > Global.
-- Chồng lấn hiệu lực cùng (ScopeType, ScopeId) do Application chặn (không dùng trigger).
IF OBJECT_ID(N'[dbo].[Ta_ScheduleAssignments]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_ScheduleAssignments] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_ScheduleAssignments_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,    -- pháp nhân của phạm vi (NULL khi ScopeType = Global); dùng để lọc scope
        [ScopeType] NVARCHAR(20) NOT NULL,
        [ScopeId] UNIQUEIDENTIFIER NULL,          -- NULL khi Global
        [WeeklyPatternId] UNIQUEIDENTIFIER NOT NULL,
        [EffectiveFrom] DATE NOT NULL,
        [EffectiveTo] DATE NULL,
        [Note] NVARCHAR(500) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_ScheduleAssignments_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_ScheduleAssignments] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_ScheduleAssignments_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_ScheduleAssignments_Weekly] FOREIGN KEY ([WeeklyPatternId]) REFERENCES [dbo].[Ta_WeeklyPatterns] ([Id]),
        CONSTRAINT [CK_Ta_ScheduleAssignments_ScopeType] CHECK ([ScopeType] IN (N'Employee', N'OrgUnit', N'Branch', N'LegalEntity', N'Global')),
        CONSTRAINT [CK_Ta_ScheduleAssignments_ScopeId] CHECK (([ScopeType] = N'Global' AND [ScopeId] IS NULL AND [LegalEntityId] IS NULL)
            OR ([ScopeType] <> N'Global' AND [ScopeId] IS NOT NULL AND [LegalEntityId] IS NOT NULL)),
        CONSTRAINT [CK_Ta_ScheduleAssignments_Range] CHECK ([EffectiveTo] IS NULL OR [EffectiveTo] >= [EffectiveFrom])
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_ScheduleAssignments_Scope]
        ON [dbo].[Ta_ScheduleAssignments] ([ScopeType], [ScopeId], [EffectiveFrom] DESC)
        INCLUDE ([EffectiveTo], [WeeklyPatternId]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_DailyOverrides]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_DailyOverrides] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_DailyOverrides_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [DailyPatternId] UNIQUEIDENTIFIER NOT NULL,
        [Source] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_DailyOverrides_Source] DEFAULT (N'Manual'),
        [Reason] NVARCHAR(500) NULL,
        [LogRuleId] UNIQUEIDENTIFIER NULL,
        [LateEarlyRuleId] UNIQUEIDENTIFIER NULL,
        [GeneralRuleId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_DailyOverrides_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_DailyOverrides] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_DailyOverrides_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_DailyOverrides_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_DailyOverrides_Pattern] FOREIGN KEY ([DailyPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_DailyOverrides_LogRule] FOREIGN KEY ([LogRuleId]) REFERENCES [dbo].[Ta_LogRules] ([Id]),
        CONSTRAINT [FK_Ta_DailyOverrides_LateEarlyRule] FOREIGN KEY ([LateEarlyRuleId]) REFERENCES [dbo].[Ta_LateEarlyRules] ([Id]),
        CONSTRAINT [FK_Ta_DailyOverrides_GeneralRule] FOREIGN KEY ([GeneralRuleId]) REFERENCES [dbo].[Ta_GeneralRules] ([Id]),
        CONSTRAINT [UQ_Ta_DailyOverrides_EmployeeDate] UNIQUE ([EmployeeId], [WorkDate]),
        CONSTRAINT [CK_Ta_DailyOverrides_Source] CHECK ([Source] IN (N'Manual', N'Import', N'MissionWeekend'))
    );
END;
GO

-- =========================================================================
-- 3.3 LOG CHẤM CÔNG
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_EmployeeTimeProfiles]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_EmployeeTimeProfiles] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_EmployeeTimeProfiles_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [AttendanceCode] NVARCHAR(50) NULL,       -- mã trên máy chấm công
        [MobileCheckInAllowed] BIT NOT NULL CONSTRAINT [DF_Ta_EmployeeTimeProfiles_Mobile] DEFAULT (0),
        [WebCheckInAllowed] BIT NOT NULL CONSTRAINT [DF_Ta_EmployeeTimeProfiles_Web] DEFAULT (0),
        [IsAttendanceExempt] BIT NOT NULL CONSTRAINT [DF_Ta_EmployeeTimeProfiles_Exempt] DEFAULT (0),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_EmployeeTimeProfiles_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_EmployeeTimeProfiles] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_EmployeeTimeProfiles_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_EmployeeTimeProfiles_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Ta_EmployeeTimeProfiles_Employee] UNIQUE ([EmployeeId])
    );

    CREATE UNIQUE NONCLUSTERED INDEX [UX_Ta_EmployeeTimeProfiles_AttendanceCode]
        ON [dbo].[Ta_EmployeeTimeProfiles] ([LegalEntityId], [AttendanceCode])
        WHERE [AttendanceCode] IS NOT NULL;
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_Devices]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_Devices] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_Devices_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [Serial] NVARCHAR(100) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [ApiKeyHash] NVARCHAR(200) NULL,          -- chỉ lưu hash (TA-DEC-05); không lưu key gốc
        [LastSeenAtUtc] DATETIME2 NULL,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_Devices_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_Devices_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_Devices] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_Devices_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_Devices_Branch] FOREIGN KEY ([BranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [UQ_Ta_Devices_Serial] UNIQUE ([LegalEntityId], [Serial])
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_CheckInLocations]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_CheckInLocations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_CheckInLocations_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [Latitude] DECIMAL(9,6) NULL,
        [Longitude] DECIMAL(9,6) NULL,
        [RadiusMeters] INT NULL,
        [WifiBssidsJson] NVARCHAR(2000) NULL,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_CheckInLocations_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_CheckInLocations_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_CheckInLocations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_CheckInLocations_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_CheckInLocations_Branch] FOREIGN KEY ([BranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [CK_Ta_CheckInLocations_Geo] CHECK (([Latitude] IS NULL AND [Longitude] IS NULL AND [RadiusMeters] IS NULL)
            OR ([Latitude] BETWEEN -90 AND 90 AND [Longitude] BETWEEN -180 AND 180 AND [RadiusMeters] BETWEEN 10 AND 5000)),
        CONSTRAINT [CK_Ta_CheckInLocations_Wifi] CHECK ([WifiBssidsJson] IS NULL OR ISJSON([WifiBssidsJson]) = 1),
        CONSTRAINT [CK_Ta_CheckInLocations_Any] CHECK ([Latitude] IS NOT NULL OR [WifiBssidsJson] IS NOT NULL)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_LogImportBatches]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LogImportBatches] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LogImportBatches_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [FileName] NVARCHAR(260) NOT NULL,
        [DocumentId] UNIQUEIDENTIFIER NULL,
        [TotalRows] INT NOT NULL CONSTRAINT [DF_Ta_LogImportBatches_Total] DEFAULT (0),
        [AcceptedRows] INT NOT NULL CONSTRAINT [DF_Ta_LogImportBatches_Accepted] DEFAULT (0),
        [RejectedRows] INT NOT NULL CONSTRAINT [DF_Ta_LogImportBatches_Rejected] DEFAULT (0),
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_LogImportBatches_Status] DEFAULT (N'Committed'),
        [ErrorsJson] NVARCHAR(MAX) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LogImportBatches_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ta_LogImportBatches] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LogImportBatches_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_LogImportBatches_Document] FOREIGN KEY ([DocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id]),
        CONSTRAINT [FK_Ta_LogImportBatches_User] FOREIGN KEY ([CreatedByUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_Ta_LogImportBatches_Status] CHECK ([Status] IN (N'Committed', N'RolledBack')),
        CONSTRAINT [CK_Ta_LogImportBatches_Rows] CHECK ([TotalRows] >= 0 AND [AcceptedRows] >= 0 AND [RejectedRows] >= 0)
    );
END;
GO

-- =========================================================================
-- 3.4 ĐƠN TỪ — cột chung: EmployeeId, LegalEntityId, Status, WorkflowInstanceId, RowVersion.
-- Engine chỉ đọc Status = 'Approved'.
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_AttendanceExplanations]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_AttendanceExplanations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_AttendanceExplanations_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [MissingType] NVARCHAR(10) NOT NULL,
        [ProposedIn] DATETIME2(0) NULL,
        [ProposedOut] DATETIME2(0) NULL,
        [Reason] NVARCHAR(1000) NOT NULL,
        [AttachmentDocumentIdsJson] NVARCHAR(2000) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_AttendanceExplanations_Status] DEFAULT (N'Draft'),
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [SubmittedAtUtc] DATETIME2 NULL,
        [DecidedAtUtc] DATETIME2 NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecisionNote] NVARCHAR(1000) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_AttendanceExplanations_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_AttendanceExplanations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_AttendanceExplanations_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceExplanations_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceExplanations_Workflow] FOREIGN KEY ([WorkflowInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]),
        CONSTRAINT [CK_Ta_AttendanceExplanations_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Approved', N'Rejected', N'Cancelled')),
        CONSTRAINT [CK_Ta_AttendanceExplanations_Missing] CHECK (([MissingType] = N'In' AND [ProposedIn] IS NOT NULL)
            OR ([MissingType] = N'Out' AND [ProposedOut] IS NOT NULL)
            OR ([MissingType] = N'Both' AND [ProposedIn] IS NOT NULL AND [ProposedOut] IS NOT NULL AND [ProposedOut] > [ProposedIn])),
        CONSTRAINT [CK_Ta_AttendanceExplanations_Attach] CHECK ([AttachmentDocumentIdsJson] IS NULL OR ISJSON([AttachmentDocumentIdsJson]) = 1)
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_AttendanceExplanations_EmployeeDate]
        ON [dbo].[Ta_AttendanceExplanations] ([EmployeeId], [WorkDate]) INCLUDE ([Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_AttendanceLogs]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_AttendanceLogs] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_AttendanceLogs_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [LogTime] DATETIME2(0) NOT NULL,          -- giờ địa phương của pháp nhân, cắt về phút
        [Source] NVARCHAR(20) NOT NULL,
        [DeviceId] UNIQUEIDENTIFIER NULL,
        [Latitude] DECIMAL(9,6) NULL,
        [Longitude] DECIMAL(9,6) NULL,
        [WifiBssid] NVARCHAR(50) NULL,
        [CheckInLocationId] UNIQUEIDENTIFIER NULL,
        [IsOutOfZone] BIT NOT NULL CONSTRAINT [DF_Ta_AttendanceLogs_OutOfZone] DEFAULT (0),
        [PhotoDocumentId] UNIQUEIDENTIFIER NULL,
        [ImportBatchId] UNIQUEIDENTIFIER NULL,
        [ExplanationId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(10) NOT NULL CONSTRAINT [DF_Ta_AttendanceLogs_Status] DEFAULT (N'Active'),
        [VoidReason] NVARCHAR(500) NULL,
        [VoidedAtUtc] DATETIME2 NULL,
        [VoidedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_AttendanceLogs_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_AttendanceLogs] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_AttendanceLogs_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceLogs_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceLogs_Device] FOREIGN KEY ([DeviceId]) REFERENCES [dbo].[Ta_Devices] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceLogs_Location] FOREIGN KEY ([CheckInLocationId]) REFERENCES [dbo].[Ta_CheckInLocations] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceLogs_Photo] FOREIGN KEY ([PhotoDocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceLogs_Import] FOREIGN KEY ([ImportBatchId]) REFERENCES [dbo].[Ta_LogImportBatches] ([Id]),
        CONSTRAINT [FK_Ta_AttendanceLogs_Explanation] FOREIGN KEY ([ExplanationId]) REFERENCES [dbo].[Ta_AttendanceExplanations] ([Id]),
        CONSTRAINT [CK_Ta_AttendanceLogs_Source] CHECK ([Source] IN (N'Device', N'Mobile', N'Web', N'Import', N'Explanation')),
        CONSTRAINT [CK_Ta_AttendanceLogs_Status] CHECK ([Status] IN (N'Active', N'Voided')),
        CONSTRAINT [CK_Ta_AttendanceLogs_Void] CHECK ([Status] = N'Active' OR [VoidReason] IS NOT NULL),
        CONSTRAINT [CK_Ta_AttendanceLogs_SourceRef] CHECK (([Source] <> N'Explanation' OR [ExplanationId] IS NOT NULL)
            AND ([Source] <> N'Import' OR [ImportBatchId] IS NOT NULL))
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_AttendanceLogs_EmployeeTime]
        ON [dbo].[Ta_AttendanceLogs] ([EmployeeId], [LogTime]) INCLUDE ([Status], [Source], [IsOutOfZone]);
    CREATE NONCLUSTERED INDEX [IX_Ta_AttendanceLogs_LegalEntityTime]
        ON [dbo].[Ta_AttendanceLogs] ([LegalEntityId], [LogTime]) INCLUDE ([EmployeeId], [Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_LeaveTypes]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LeaveTypes] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [Code] NVARCHAR(50) NOT NULL,
        [Name] NVARCHAR(200) NOT NULL,
        [PayType] NVARCHAR(20) NOT NULL,
        [DeductBalance] BIT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_Deduct] DEFAULT (0),
        [AllowDay] BIT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_Day] DEFAULT (1),
        [AllowHalfDay] BIT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_Half] DEFAULT (1),
        [AllowHour] BIT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_Hour] DEFAULT (0),
        [RequiresAttachment] BIT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_Attach] DEFAULT (0),
        [MaxDaysPerRequest] DECIMAL(6,2) NULL,
        [OrderIndex] INT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_Order] DEFAULT (0),
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LeaveTypes_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_LeaveTypes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LeaveTypes_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Ta_LeaveTypes_Code] UNIQUE ([LegalEntityId], [Code]),
        CONSTRAINT [CK_Ta_LeaveTypes_PayType] CHECK ([PayType] IN (N'Paid', N'Unpaid', N'SocialInsurance')),
        CONSTRAINT [CK_Ta_LeaveTypes_Units] CHECK ([AllowDay] = 1 OR [AllowHalfDay] = 1 OR [AllowHour] = 1),
        CONSTRAINT [CK_Ta_LeaveTypes_Max] CHECK ([MaxDaysPerRequest] IS NULL OR [MaxDaysPerRequest] > 0)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_LeaveRequests]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LeaveRequests] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LeaveRequests_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [LeaveTypeId] UNIQUEIDENTIFIER NOT NULL,
        [FromDate] DATE NOT NULL,
        [ToDate] DATE NOT NULL,
        [TotalMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LeaveRequests_Total] DEFAULT (0),
        [TotalDays] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_LeaveRequests_Days] DEFAULT (0),
        [Reason] NVARCHAR(1000) NULL,
        [AttachmentDocumentIdsJson] NVARCHAR(2000) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_LeaveRequests_Status] DEFAULT (N'Draft'),
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [SubmittedAtUtc] DATETIME2 NULL,
        [DecidedAtUtc] DATETIME2 NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecisionNote] NVARCHAR(1000) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LeaveRequests_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_LeaveRequests] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LeaveRequests_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_LeaveRequests_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_LeaveRequests_Type] FOREIGN KEY ([LeaveTypeId]) REFERENCES [dbo].[Ta_LeaveTypes] ([Id]),
        CONSTRAINT [FK_Ta_LeaveRequests_Workflow] FOREIGN KEY ([WorkflowInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]),
        CONSTRAINT [CK_Ta_LeaveRequests_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Approved', N'Rejected', N'Cancelled')),
        CONSTRAINT [CK_Ta_LeaveRequests_Range] CHECK ([ToDate] >= [FromDate]),
        CONSTRAINT [CK_Ta_LeaveRequests_Totals] CHECK ([TotalMinutes] >= 0 AND [TotalDays] >= 0),
        CONSTRAINT [CK_Ta_LeaveRequests_Attach] CHECK ([AttachmentDocumentIdsJson] IS NULL OR ISJSON([AttachmentDocumentIdsJson]) = 1)
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_LeaveRequests_EmployeeDates]
        ON [dbo].[Ta_LeaveRequests] ([EmployeeId], [FromDate], [ToDate]) INCLUDE ([Status], [LeaveTypeId]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_LeaveRequestIntervals]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LeaveRequestIntervals] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LeaveRequestIntervals_Id] DEFAULT NEWSEQUENTIALID(),
        [LeaveRequestId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [Unit] NVARCHAR(10) NOT NULL,
        [HalfDaySession] NVARCHAR(2) NULL,
        [StartAt] DATETIME2(0) NOT NULL,
        [EndAt] DATETIME2(0) NOT NULL,
        [Minutes] INT NOT NULL,
        CONSTRAINT [PK_Ta_LeaveRequestIntervals] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LeaveRequestIntervals_Request] FOREIGN KEY ([LeaveRequestId]) REFERENCES [dbo].[Ta_LeaveRequests] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_Ta_LeaveRequestIntervals_Day] UNIQUE ([LeaveRequestId], [WorkDate], [StartAt]),
        CONSTRAINT [CK_Ta_LeaveRequestIntervals_Unit] CHECK ([Unit] IN (N'Day', N'HalfDay', N'Hour')),
        CONSTRAINT [CK_Ta_LeaveRequestIntervals_Half] CHECK (([Unit] = N'HalfDay' AND [HalfDaySession] IN (N'AM', N'PM'))
            OR ([Unit] <> N'HalfDay' AND [HalfDaySession] IS NULL)),
        CONSTRAINT [CK_Ta_LeaveRequestIntervals_Range] CHECK ([EndAt] > [StartAt] AND [Minutes] > 0)
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_LeaveRequestIntervals_WorkDate]
        ON [dbo].[Ta_LeaveRequestIntervals] ([WorkDate]) INCLUDE ([LeaveRequestId], [StartAt], [EndAt]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_LeaveEntitlements]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LeaveEntitlements] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LeaveEntitlements_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [LeaveTypeId] UNIQUEIDENTIFIER NOT NULL,
        [Year] SMALLINT NOT NULL,
        [Month] TINYINT NULL,                     -- NULL = cả năm
        [Days] DECIMAL(6,2) NOT NULL,
        [Note] NVARCHAR(500) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LeaveEntitlements_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_LeaveEntitlements] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LeaveEntitlements_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_LeaveEntitlements_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_LeaveEntitlements_Type] FOREIGN KEY ([LeaveTypeId]) REFERENCES [dbo].[Ta_LeaveTypes] ([Id]),
        CONSTRAINT [UQ_Ta_LeaveEntitlements] UNIQUE ([EmployeeId], [LeaveTypeId], [Year], [Month]),
        CONSTRAINT [CK_Ta_LeaveEntitlements_Year] CHECK ([Year] BETWEEN 2000 AND 2100),
        CONSTRAINT [CK_Ta_LeaveEntitlements_Month] CHECK ([Month] IS NULL OR [Month] BETWEEN 1 AND 12)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_MissionRequests]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_MissionRequests] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_MissionRequests_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [MissionKind] NVARCHAR(20) NOT NULL,
        [Unit] NVARCHAR(10) NOT NULL,
        [FromDate] DATE NOT NULL,
        [ToDate] DATE NOT NULL,
        [Location] NVARCHAR(300) NULL,
        [CountryCode] NVARCHAR(3) NULL,
        [Purpose] NVARCHAR(1000) NULL,
        [EstimatedCost] DECIMAL(18,2) NULL,
        [CurrencyCode] NVARCHAR(3) NULL,
        [ContactName] NVARCHAR(200) NULL,
        [ContactPhone] NVARCHAR(50) NULL,
        [AttachmentDocumentIdsJson] NVARCHAR(2000) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_MissionRequests_Status] DEFAULT (N'Draft'),
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [SubmittedAtUtc] DATETIME2 NULL,
        [DecidedAtUtc] DATETIME2 NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecisionNote] NVARCHAR(1000) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_MissionRequests_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_MissionRequests] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_MissionRequests_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_MissionRequests_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_MissionRequests_Workflow] FOREIGN KEY ([WorkflowInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]),
        CONSTRAINT [CK_Ta_MissionRequests_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Approved', N'Rejected', N'Cancelled')),
        CONSTRAINT [CK_Ta_MissionRequests_Kind] CHECK ([MissionKind] IN (N'Domestic', N'Overseas', N'Wfh')),
        CONSTRAINT [CK_Ta_MissionRequests_Unit] CHECK ([Unit] IN (N'Hour', N'HalfDay', N'Day', N'MultiDay')),
        CONSTRAINT [CK_Ta_MissionRequests_Range] CHECK ([ToDate] >= [FromDate]),
        CONSTRAINT [CK_Ta_MissionRequests_Cost] CHECK ([EstimatedCost] IS NULL OR ([EstimatedCost] >= 0 AND [CurrencyCode] IS NOT NULL)),
        CONSTRAINT [CK_Ta_MissionRequests_Attach] CHECK ([AttachmentDocumentIdsJson] IS NULL OR ISJSON([AttachmentDocumentIdsJson]) = 1)
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_MissionRequests_EmployeeDates]
        ON [dbo].[Ta_MissionRequests] ([EmployeeId], [FromDate], [ToDate]) INCLUDE ([Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_MissionRequestIntervals]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_MissionRequestIntervals] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_MissionRequestIntervals_Id] DEFAULT NEWSEQUENTIALID(),
        [MissionRequestId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [StartAt] DATETIME2(0) NOT NULL,
        [EndAt] DATETIME2(0) NOT NULL,
        [Minutes] INT NOT NULL,
        CONSTRAINT [PK_Ta_MissionRequestIntervals] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_MissionRequestIntervals_Request] FOREIGN KEY ([MissionRequestId]) REFERENCES [dbo].[Ta_MissionRequests] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [UQ_Ta_MissionRequestIntervals_Day] UNIQUE ([MissionRequestId], [WorkDate], [StartAt]),
        CONSTRAINT [CK_Ta_MissionRequestIntervals_Range] CHECK ([EndAt] > [StartAt] AND [Minutes] > 0)
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_MissionRequestIntervals_WorkDate]
        ON [dbo].[Ta_MissionRequestIntervals] ([WorkDate]) INCLUDE ([MissionRequestId], [StartAt], [EndAt]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_OtRequests]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_OtRequests] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_OtRequests_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [Mode] NVARCHAR(10) NOT NULL,
        [StartAt] DATETIME2(0) NULL,
        [EndAt] DATETIME2(0) NULL,
        [BeforeNonOtHours] DECIMAL(5,2) NULL,
        [CenterNonOtHours] DECIMAL(5,2) NULL,
        [AfterNonOtHours] DECIMAL(5,2) NULL,
        [Compensation] NVARCHAR(10) NOT NULL CONSTRAINT [DF_Ta_OtRequests_Comp] DEFAULT (N'Pay'),
        [IsLateRegistration] BIT NOT NULL CONSTRAINT [DF_Ta_OtRequests_Late] DEFAULT (0),
        [Reason] NVARCHAR(1000) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_OtRequests_Status] DEFAULT (N'Draft'),
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [SubmittedAtUtc] DATETIME2 NULL,
        [DecidedAtUtc] DATETIME2 NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecisionNote] NVARCHAR(1000) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_OtRequests_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_OtRequests] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_OtRequests_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_OtRequests_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_OtRequests_Workflow] FOREIGN KEY ([WorkflowInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]),
        CONSTRAINT [CK_Ta_OtRequests_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Approved', N'Rejected', N'Cancelled')),
        CONSTRAINT [CK_Ta_OtRequests_Comp] CHECK ([Compensation] IN (N'Pay', N'CompOff')),
        CONSTRAINT [CK_Ta_OtRequests_Mode] CHECK (
            ([Mode] = N'TimeRange' AND [StartAt] IS NOT NULL AND [EndAt] IS NOT NULL AND [EndAt] > [StartAt])
            OR ([Mode] = N'ByHour' AND [StartAt] IS NULL AND [EndAt] IS NULL
                AND ISNULL([BeforeNonOtHours], 0) + ISNULL([CenterNonOtHours], 0) + ISNULL([AfterNonOtHours], 0) > 0
                AND ISNULL([BeforeNonOtHours], 0) >= 0 AND ISNULL([CenterNonOtHours], 0) >= 0 AND ISNULL([AfterNonOtHours], 0) >= 0))
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_OtRequests_EmployeeDate]
        ON [dbo].[Ta_OtRequests] ([EmployeeId], [WorkDate]) INCLUDE ([Status], [Compensation]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_LateEarlyRequests]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LateEarlyRequests] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LateEarlyRequests_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [FromDate] DATE NOT NULL,
        [ToDate] DATE NOT NULL,
        [LateInMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LateEarlyRequests_Late] DEFAULT (0),
        [EarlyOutMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LateEarlyRequests_Early] DEFAULT (0),
        [ReasonType] NVARCHAR(20) NOT NULL,
        [Reason] NVARCHAR(1000) NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_LateEarlyRequests_Status] DEFAULT (N'Draft'),
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [SubmittedAtUtc] DATETIME2 NULL,
        [DecidedAtUtc] DATETIME2 NULL,
        [DecidedByUserId] UNIQUEIDENTIFIER NULL,
        [DecisionNote] NVARCHAR(1000) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LateEarlyRequests_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_LateEarlyRequests] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LateEarlyRequests_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_LateEarlyRequests_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_LateEarlyRequests_Workflow] FOREIGN KEY ([WorkflowInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]),
        CONSTRAINT [CK_Ta_LateEarlyRequests_Status] CHECK ([Status] IN (N'Draft', N'Submitted', N'Approved', N'Rejected', N'Cancelled')),
        CONSTRAINT [CK_Ta_LateEarlyRequests_Range] CHECK ([ToDate] >= [FromDate]),
        CONSTRAINT [CK_Ta_LateEarlyRequests_Minutes] CHECK ([LateInMinutes] >= 0 AND [EarlyOutMinutes] >= 0
            AND [LateInMinutes] + [EarlyOutMinutes] > 0 AND [LateInMinutes] <= 480 AND [EarlyOutMinutes] <= 480),
        CONSTRAINT [CK_Ta_LateEarlyRequests_ReasonType] CHECK ([ReasonType] IN (N'ChildCare', N'Personal', N'Other'))
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_LateEarlyRequests_EmployeeDates]
        ON [dbo].[Ta_LateEarlyRequests] ([EmployeeId], [FromDate], [ToDate]) INCLUDE ([Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_CompOffLedger]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_CompOffLedger] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_CompOffLedger_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [EntryDate] DATE NOT NULL,
        [Minutes] INT NOT NULL,                   -- + phát sinh / − sử dụng, hết hạn, điều chỉnh
        [SourceType] NVARCHAR(10) NOT NULL,
        [SourceId] UNIQUEIDENTIFIER NULL,
        [ExpireDate] DATE NULL,
        [Note] NVARCHAR(500) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_CompOffLedger_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ta_CompOffLedger] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_CompOffLedger_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_CompOffLedger_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Ta_CompOffLedger_Source] CHECK ([SourceType] IN (N'Ot', N'LeaveUse', N'Adjust', N'Expire')),
        CONSTRAINT [CK_Ta_CompOffLedger_Minutes] CHECK ([Minutes] <> 0)
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_CompOffLedger_Employee]
        ON [dbo].[Ta_CompOffLedger] ([EmployeeId], [EntryDate]) INCLUDE ([Minutes], [ExpireDate]);
    -- Một nguồn OT / đơn nghỉ chỉ ghi sổ một lần cho mỗi loại (chống ghi trùng khi tính lại)
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Ta_CompOffLedger_Source]
        ON [dbo].[Ta_CompOffLedger] ([SourceType], [SourceId], [EntryDate])
        WHERE [SourceId] IS NOT NULL AND [SourceType] IN (N'Ot', N'LeaveUse');
END;
GO

-- =========================================================================
-- 3.5 KỲ CÔNG & KẾT QUẢ
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_TimecardPeriods]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_TimecardPeriods] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_TimecardPeriods_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [Code] NVARCHAR(20) NOT NULL,
        [FromDate] DATE NOT NULL,
        [ToDate] DATE NOT NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_TimecardPeriods_Status] DEFAULT (N'Open'),
        [ConfirmationDueDate] DATE NULL,
        [LockedAtUtc] DATETIME2 NULL,
        [LockedByUserId] UNIQUEIDENTIFIER NULL,
        [ReopenReason] NVARCHAR(1000) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_TimecardPeriods_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_TimecardPeriods] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_TimecardPeriods_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Ta_TimecardPeriods_Code] UNIQUE ([LegalEntityId], [Code]),
        CONSTRAINT [CK_Ta_TimecardPeriods_Status] CHECK ([Status] IN (N'Open', N'EmployeeConfirming', N'ManagerApproving', N'Locked')),
        CONSTRAINT [CK_Ta_TimecardPeriods_Range] CHECK ([ToDate] >= [FromDate] AND DATEDIFF(DAY, [FromDate], [ToDate]) <= 62),
        CONSTRAINT [CK_Ta_TimecardPeriods_Lock] CHECK ([Status] <> N'Locked' OR ([LockedAtUtc] IS NOT NULL AND [LockedByUserId] IS NOT NULL))
    );
    -- Chồng lấn kỳ trong cùng pháp nhân do Application chặn.
    CREATE NONCLUSTERED INDEX [IX_Ta_TimecardPeriods_Range]
        ON [dbo].[Ta_TimecardPeriods] ([LegalEntityId], [FromDate], [ToDate]) INCLUDE ([Status]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_CalcRuns]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_CalcRuns] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_CalcRuns_Id] DEFAULT NEWSEQUENTIALID(),
        [Trigger] NVARCHAR(20) NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [FromDate] DATE NOT NULL,
        [ToDate] DATE NOT NULL,
        [EmployeeCount] INT NOT NULL CONSTRAINT [DF_Ta_CalcRuns_Count] DEFAULT (0),
        [DayRowCount] INT NOT NULL CONSTRAINT [DF_Ta_CalcRuns_Rows] DEFAULT (0),
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_CalcRuns_Status] DEFAULT (N'Queued'),
        [StartedAtUtc] DATETIME2 NULL,
        [FinishedAtUtc] DATETIME2 NULL,
        [DurationMs] INT NULL,
        [ErrorJson] NVARCHAR(MAX) NULL,
        [ParametersJson] NVARCHAR(MAX) NULL,
        [RequestedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_CalcRuns_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ta_CalcRuns] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_CalcRuns_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [CK_Ta_CalcRuns_Trigger] CHECK ([Trigger] IN (N'Nightly', N'RequestApproved', N'LogChanged', N'Manual')),
        CONSTRAINT [CK_Ta_CalcRuns_Status] CHECK ([Status] IN (N'Queued', N'Running', N'Succeeded', N'Failed', N'Skipped')),
        CONSTRAINT [CK_Ta_CalcRuns_Range] CHECK ([ToDate] >= [FromDate])
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_CalcRuns_LegalEntityCreated]
        ON [dbo].[Ta_CalcRuns] ([LegalEntityId], [CreatedAtUtc] DESC) INCLUDE ([Status], [Trigger]);
END;
GO

-- Kết quả ngày (thay TA_TimeCardDate): giá trị do engine ghi; sửa tay nằm ở Ta_TimecardDayOverrides (D11).
IF OBJECT_ID(N'[dbo].[Ta_TimecardDays]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_TimecardDays] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Id] DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [PeriodId] UNIQUEIDENTIFIER NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [DailyPatternId] UNIQUEIDENTIFIER NULL,
        [ShiftId] UNIQUEIDENTIFIER NULL,
        [ShiftName] NVARCHAR(200) NULL,
        [DayType] NVARCHAR(10) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_DayType] DEFAULT (N'Workday'),
        [HolidayName] NVARCHAR(200) NULL,
        -- Log
        [FirstIn] DATETIME2(0) NULL,
        [LastOut] DATETIME2(0) NULL,
        [LogPairsJson] NVARCHAR(2000) NULL,
        -- Thời gian (phút)
        [RequiredMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Required] DEFAULT (0),
        [RawLogMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_RawLog] DEFAULT (0),
        [WorkingMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Working] DEFAULT (0),
        [NonOtMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_NonOt] DEFAULT (0),
        [LeaveMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Leave] DEFAULT (0),
        [PaidLeaveMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_PaidLeave] DEFAULT (0),
        [UnpaidLeaveMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_UnpaidLeave] DEFAULT (0),
        [SocialInsuranceLeaveMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_SiLeave] DEFAULT (0),
        [MissionMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Mission] DEFAULT (0),
        [AbsentMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Absent] DEFAULT (0),
        [TotalMinutesForCardCount] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_ForCard] DEFAULT (0),
        -- Đêm
        [NightMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Night] DEFAULT (0),
        [NightNonOtMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_NightNonOt] DEFAULT (0),
        -- Trễ / sớm (Real vs Calculated)
        [RealLateMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_RealLate] DEFAULT (0),
        [CalculatedLateMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_CalcLate] DEFAULT (0),
        [RealEarlyMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_RealEarly] DEFAULT (0),
        [CalculatedEarlyMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_CalcEarly] DEFAULT (0),
        -- OT (phút) — lưu đủ 10 mức (D5)
        [OtRealMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_OtReal] DEFAULT (0),
        [OtApprovedMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_OtApproved] DEFAULT (0),
        [Ot1Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot1] DEFAULT (0),
        [Ot2Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot2] DEFAULT (0),
        [Ot3Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot3] DEFAULT (0),
        [Ot4Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot4] DEFAULT (0),
        [Ot5Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot5] DEFAULT (0),
        [Ot6Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot6] DEFAULT (0),
        [Ot7Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot7] DEFAULT (0),
        [Ot8Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot8] DEFAULT (0),
        [Ot9Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot9] DEFAULT (0),
        [Ot10Minutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Ot10] DEFAULT (0),
        [OtCompOffMinutes] INT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_OtCompOff] DEFAULT (0),
        -- Công
        [ShiftCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_ShiftCard] DEFAULT (0),
        [WorkingCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_WorkingCard] DEFAULT (0),
        [LeavePaidCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_PaidCard] DEFAULT (0),
        [LeaveUnpaidCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_UnpaidCard] DEFAULT (0),
        [LeaveSocialInsuranceCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_SiCard] DEFAULT (0),
        [MissionCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_MissionCard] DEFAULT (0),
        [AbsentCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_AbsentCard] DEFAULT (0),
        [RecognizedCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_RecognizedCard] DEFAULT (0),
        -- Trạng thái
        [CalculationStatus] NVARCHAR(30) NULL,
        [DebugNote] NVARCHAR(1000) NULL,
        [HasOverlapConflict] BIT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_Conflict] DEFAULT (0),
        [HasOutOfZoneLog] BIT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_OutOfZone] DEFAULT (0),
        [HasOverride] BIT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_HasOverride] DEFAULT (0),
        [IsDeleted] BIT NOT NULL CONSTRAINT [DF_Ta_TimecardDays_IsDeleted] DEFAULT (0),
        [CalcRunId] UNIQUEIDENTIFIER NULL,
        [CalculatedAtUtc] DATETIME2 NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_TimecardDays_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_TimecardDays] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_Period] FOREIGN KEY ([PeriodId]) REFERENCES [dbo].[Ta_TimecardPeriods] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_OrgUnit] FOREIGN KEY ([OrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_Branch] FOREIGN KEY ([BranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_Pattern] FOREIGN KEY ([DailyPatternId]) REFERENCES [dbo].[Ta_DailyPatterns] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_Shift] FOREIGN KEY ([ShiftId]) REFERENCES [dbo].[Ta_Shifts] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDays_CalcRun] FOREIGN KEY ([CalcRunId]) REFERENCES [dbo].[Ta_CalcRuns] ([Id]),
        CONSTRAINT [UQ_Ta_TimecardDays_EmployeeDate] UNIQUE ([EmployeeId], [WorkDate]),
        CONSTRAINT [CK_Ta_TimecardDays_DayType] CHECK ([DayType] IN (N'Workday', N'Weekend', N'Holiday')),
        CONSTRAINT [CK_Ta_TimecardDays_LogPairs] CHECK ([LogPairsJson] IS NULL OR ISJSON([LogPairsJson]) = 1)
    );

    CREATE NONCLUSTERED INDEX [IX_Ta_TimecardDays_LegalEntityDate]
        ON [dbo].[Ta_TimecardDays] ([LegalEntityId], [WorkDate]) INCLUDE ([EmployeeId], [OrgUnitId], [IsDeleted]);
    CREATE NONCLUSTERED INDEX [IX_Ta_TimecardDays_Period]
        ON [dbo].[Ta_TimecardDays] ([PeriodId], [OrgUnitId]) INCLUDE ([EmployeeId], [WorkDate], [IsDeleted]);
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_TimecardDayOverrides]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_TimecardDayOverrides] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_TimecardDayOverrides_Id] DEFAULT NEWSEQUENTIALID(),
        [TimecardDayId] UNIQUEIDENTIFIER NOT NULL,
        [FieldName] NVARCHAR(50) NOT NULL,        -- whitelist ở Application
        [OverrideValue] DECIMAL(10,3) NOT NULL,
        [Reason] NVARCHAR(1000) NOT NULL,
        [IsActive] BIT NOT NULL CONSTRAINT [DF_Ta_TimecardDayOverrides_IsActive] DEFAULT (1),
        [CreatedByUserId] UNIQUEIDENTIFIER NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_TimecardDayOverrides_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [DeactivatedByUserId] UNIQUEIDENTIFIER NULL,
        [DeactivatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_TimecardDayOverrides] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_TimecardDayOverrides_Day] FOREIGN KEY ([TimecardDayId]) REFERENCES [dbo].[Ta_TimecardDays] ([Id]),
        CONSTRAINT [FK_Ta_TimecardDayOverrides_User] FOREIGN KEY ([CreatedByUserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );

    -- Mỗi trường chỉ có tối đa một override đang hiệu lực
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Ta_TimecardDayOverrides_Active]
        ON [dbo].[Ta_TimecardDayOverrides] ([TimecardDayId], [FieldName])
        WHERE [IsActive] = 1;
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_TimecardConfirmations]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_TimecardConfirmations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_TimecardConfirmations_Id] DEFAULT NEWSEQUENTIALID(),
        [PeriodId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_TimecardConfirmations_Status] DEFAULT (N'Pending'),
        [DisputedDatesJson] NVARCHAR(2000) NULL,
        [Comment] NVARCHAR(1000) NULL,
        [RespondedAtUtc] DATETIME2 NULL,
        [ResolvedByUserId] UNIQUEIDENTIFIER NULL,
        [ResolvedAtUtc] DATETIME2 NULL,
        [ResolutionNote] NVARCHAR(1000) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_TimecardConfirmations_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_TimecardConfirmations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_TimecardConfirmations_Period] FOREIGN KEY ([PeriodId]) REFERENCES [dbo].[Ta_TimecardPeriods] ([Id]),
        CONSTRAINT [FK_Ta_TimecardConfirmations_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [UQ_Ta_TimecardConfirmations] UNIQUE ([PeriodId], [EmployeeId]),
        CONSTRAINT [CK_Ta_TimecardConfirmations_Status] CHECK ([Status] IN (N'Pending', N'Confirmed', N'AutoConfirmed', N'Disputed', N'Resolved')),
        CONSTRAINT [CK_Ta_TimecardConfirmations_Dispute] CHECK ([DisputedDatesJson] IS NULL OR ISJSON([DisputedDatesJson]) = 1)
    );
END;
GO

IF OBJECT_ID(N'[dbo].[Ta_TimecardApprovals]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_TimecardApprovals] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_TimecardApprovals_Id] DEFAULT NEWSEQUENTIALID(),
        [PeriodId] UNIQUEIDENTIFIER NOT NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NOT NULL,
        [WorkflowInstanceId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(20) NOT NULL CONSTRAINT [DF_Ta_TimecardApprovals_Status] DEFAULT (N'Pending'),
        [CurrentStep] NVARCHAR(100) NULL,
        [Comment] NVARCHAR(1000) NULL,
        [ApprovedAtUtc] DATETIME2 NULL,
        [ResetCount] INT NOT NULL CONSTRAINT [DF_Ta_TimecardApprovals_Reset] DEFAULT (0),
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_TimecardApprovals_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_TimecardApprovals] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_TimecardApprovals_Period] FOREIGN KEY ([PeriodId]) REFERENCES [dbo].[Ta_TimecardPeriods] ([Id]),
        CONSTRAINT [FK_Ta_TimecardApprovals_OrgUnit] FOREIGN KEY ([OrgUnitId]) REFERENCES [dbo].[Org_Units] ([Id]),
        CONSTRAINT [FK_Ta_TimecardApprovals_Workflow] FOREIGN KEY ([WorkflowInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]),
        CONSTRAINT [UQ_Ta_TimecardApprovals] UNIQUE ([PeriodId], [OrgUnitId]),
        CONSTRAINT [CK_Ta_TimecardApprovals_Status] CHECK ([Status] IN (N'Pending', N'InProgress', N'Approved', N'Rejected'))
    );
END;
GO

-- =========================================================================
-- Cài đặt theo pháp nhân (thay TA_Rules_Global) — đặt cuối vì tham chiếu Sys_BusinessCalendars
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_LegalEntitySettings]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_LegalEntitySettings] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [NightStartMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_NightStart] DEFAULT (1320),  -- 22:00
        [NightEndMinutes] INT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_NightEnd] DEFAULT (360),       -- 06:00 hôm sau
        [PeriodStartDay] TINYINT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_PeriodStart] DEFAULT (1),
        [CompOffEnabled] BIT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_CompOff] DEFAULT (0),
        [CompOffExpiryMonths] INT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_CompOffExpiry] DEFAULT (0),
        [ConfirmationDays] INT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_ConfirmDays] DEFAULT (3),
        [OtLateRegistrationDays] INT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_OtLate] DEFAULT (0),
        [MobilePhotoRequired] BIT NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_Photo] DEFAULT (0),
        [DefaultCalendarId] UNIQUEIDENTIFIER NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_LegalEntitySettings_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_LegalEntitySettings] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_LegalEntitySettings_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_LegalEntitySettings_Calendar] FOREIGN KEY ([DefaultCalendarId]) REFERENCES [dbo].[Sys_BusinessCalendars] ([Id]),
        CONSTRAINT [UQ_Ta_LegalEntitySettings_LegalEntity] UNIQUE ([LegalEntityId]),
        CONSTRAINT [CK_Ta_LegalEntitySettings_Night] CHECK ([NightStartMinutes] BETWEEN 0 AND 1439 AND [NightEndMinutes] BETWEEN 0 AND 1439
            AND [NightStartMinutes] <> [NightEndMinutes]),
        CONSTRAINT [CK_Ta_LegalEntitySettings_PeriodStart] CHECK ([PeriodStartDay] BETWEEN 1 AND 28),
        CONSTRAINT [CK_Ta_LegalEntitySettings_Days] CHECK ([CompOffExpiryMonths] BETWEEN 0 AND 60 AND [ConfirmationDays] BETWEEN 0 AND 31
            AND [OtLateRegistrationDays] BETWEEN 0 AND 62)
    );
END;
GO

PRINT '--- Migration 20261204_0098 completed ---';
GO
