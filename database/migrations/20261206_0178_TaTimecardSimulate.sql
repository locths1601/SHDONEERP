-- =========================================================================
-- MIGRATION: 20261206_0178_TaTimecardSimulate.sql
-- Module: TA — Chấm công & Nghỉ phép (ticket S2 "engine: giả lập một ngày của ca đã lưu")
-- Thiết kế: docs/superpowers/specs/2026-12-05-ta-shift-copy-simulation-design.md §6.2
--
-- sp_Ta_Timecard_Simulate — thủ tục điều phối THỨ HAI của bộ tính công. Cùng bảng tạm (chép nguyên văn từ
-- sp_Ta_Timecard_Calculate của 0177 — test TaEngineSimulateParityTests.SourceAndWorkTables_AreDefinedIdentically_* giữ việc
-- này) và cùng thứ tự phase, nhưng KHÔNG gọi thủ tục nguồn sp_Ta_Timecard_Src_* nào: tự điền #Emp + 6 bảng nguồn từ tham số
-- rồi gọi đúng các phase sp_Ta_Timecard_Calc_* mà tính công thật dùng → kết quả khớp bảng công theo cấu trúc.
--
--   Một nhân viên ảo (NEWID()), một ngày công cố định 2026-01-05 (Thứ Hai, không phải lễ), một mẫu ngày ảo (NEWID(): Context
--   coi ngày không có mẫu ngày là NoSchedule), nguồn lịch N'Simulation'. Không kỳ công, không chi nhánh / đơn vị, có hợp đồng,
--   không miễn chấm công theo hồ sơ (miễn chấm công của CA vẫn áp, qua Calc_Context). Ba cột Override*RuleId của #DaySrc để
--   NULL (quy tắc theo ca).
--   @DayKind:
--     Required  RequiredOneShift 1, ResolvedDayType Workday        → DayType Workday, OtDayType Workday
--     Optional  RequiredOneShift 0, ResolvedDayType Workday        → DayType Workday, OtDayType Weekend (golden OTD, D_HC_OPT)
--     Holiday   RequiredOneShift 1, ResolvedDayType Holiday, HolidayName N'Ngày lễ (giả lập)'
--   @InputJson (OPENJSON; mọi giờ = phút kể từ 00:00 của ngày công, 0…2880, > 1440 = hôm sau):
--     {"punches":[{"minute":492,"outOfZone":false}],
--      "leaves":[{"leaveTypeId":"…","unit":"Day|HalfDay|Hour","halfDaySession":"AM|PM","startMinute":…,"endMinute":…}],
--      "missions":[{"unit":"Hour|HalfDay|Day|MultiDay","halfDaySession":null,"startMinute":600,"endMinute":720}],
--      "ots":[{"mode":"TimeRange|ByHour","startMinute":1080,"endMinute":1200,"beforeHours":null,"centerHours":null,
--              "afterHours":null,"compensation":"Pay|CompOff"}],
--      "lateEarly":{"lateInMinutes":0,"earlyOutMinutes":0}}
--   Mỗi dòng nghỉ / công tác / OT mang một Id đơn giữ chỗ NEWID() (OtRequestId để quy đổi nghỉ bù chạy như đơn thật);
--   CreatedAtUtc của OT theo thứ tự trong mảng (đơn đứng trước thắng phần chồng lấn, như đơn tạo trước).
--   Nghỉ Day / HalfDay và công tác Day / MultiDay: giờ do phase tính lại từ ca, phút đầu vào bỏ qua (thiếu → 00:00).
--   Đơn trễ / sớm: chỉ thành một dòng #LateEarlySrc khi có ít nhất một phút (như không có đơn khi cả hai bằng 0).
--
-- Hợp đồng #LogSrc (0177): Calc_Logs không lọc trạng thái log hay khoảng đọc nữa — nó tin #LogSrc chỉ chứa log ĐANG HIỆU LỰC
-- trong khoảng −1 … +3 ngày quanh ngày tính. Lần chấm giả lập thoả theo cấu trúc: phút 0…2880 của ngày công, luôn hiệu lực.
--
-- Fail-closed → RS1 + RS2 RỖNG (đủ cột), không lỗi: tham số NULL; @DayKind ngoài ba giá trị; người gọi không có
-- ta.setup.view tại @LegalEntityId (fn_Ta_CanSee); ca không tồn tại hoặc thuộc pháp nhân khác (ca chung / ca của pháp nhân
-- đều được; ca NGỪNG DÙNG vẫn giả lập được); JSON hỏng (ISJSON = 0, không phải object, danh sách không phải mảng, phần tử
-- không phải object, giá trị sai kiểu); quá 10 lần chấm / 3 nghỉ / 2 công tác / 3 OT; loại nghỉ không dùng được cho pháp
-- nhân (không tồn tại, của pháp nhân khác, ngừng dùng, không cho đơn vị đó); giá trị ngoài miền (phút ngoài 0…2880,
-- khoảng giờ rỗng, đơn vị / buổi / chế độ / hình thức bù lạ, số âm).
--
-- Result set: RS1 DailyResult + RS2 OtRequestResult đúng cột / thứ tự của sp_Ta_Timecard_Calculate. @IsDebug = 1 trả thêm
-- RS3 PeriodCalculation và RS4 Timeline (đúng câu SELECT của bộ debug 0108 / 0177), không bộ nào khác.
--
-- Phụ thuộc: 0100 (fn_Ta_CanSee), 0177 (bảng nguồn + phase lấy vào đọc bảng nguồn), mọi phase Calc_* hiện hành.
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Chỉ đọc: không ghi bảng thật nào, không đọc bảng nhân viên
--         nào, không transaction, không NOLOCK, không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0178: TA engine — simulate one day of a saved shift ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Simulate]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @ShiftId UNIQUEIDENTIFIER = NULL,
    @DayKind NVARCHAR(10) = NULL,               -- Required | Optional | Holiday
    @InputJson NVARCHAR(MAX) = NULL,
    @IsDebug BIT = 1
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @WorkDate DATE = '20260105';        -- ngày công danh nghĩa: Thứ Hai, không phải lễ
    DECLARE @Day0 DATETIME2(0) = CAST(@WorkDate AS DATETIME2(0));
    DECLARE @EmployeeId UNIQUEIDENTIFIER = NEWID();   -- nhân viên ảo
    DECLARE @Ok BIT = 0;

    -- ---------------------------------------------------------------- Bảng tạm: chép NGUYÊN VĂN từ sp_Ta_Timecard_Calculate (0177)
    -- (#EmpInput không có: chỉ thủ tục nguồn Src_Context đọc nó).
    CREATE TABLE #Emp (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
        [FirstStart] DATE NULL,                 -- ngày bắt đầu hợp đồng sớm nhất
        [LastEnd] DATE NULL,                    -- ngày kết thúc hợp đồng muộn nhất (9999-12-31 = chưa kết thúc)
        [HasEmploymentRows] BIT NOT NULL);

    CREATE TABLE #Day (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [PeriodId] UNIQUEIDENTIFIER NULL,
        [PeriodStatus] NVARCHAR(20) NULL,
        [ScheduleSource] NVARCHAR(20) NOT NULL,
        [DailyPatternId] UNIQUEIDENTIFIER NULL,
        [ShiftId] UNIQUEIDENTIFIER NULL,
        [ShiftName] NVARCHAR(200) NULL,
        [ResolvedDayType] NVARCHAR(10) NULL,    -- giá trị của fn_Ta_ResolveSchedule (NULL = không có lịch)
        [DayType] NVARCHAR(10) NOT NULL,        -- giá trị lưu: Workday | Weekend | Holiday
        [HolidayName] NVARCHAR(200) NULL,
        [RequiredOneShift] BIT NOT NULL,
        [HasEmployment] BIT NOT NULL,
        [ShiftCardCountShift] DECIMAL(6, 3) NOT NULL DEFAULT (0),   -- công của ca (chưa xét ngày có bắt buộc hay không)
        [TheoryNonOtMinutes] INT NOT NULL DEFAULT (0),
        [LogRuleId] UNIQUEIDENTIFIER NULL,
        [LateEarlyRuleId] UNIQUEIDENTIFIER NULL,
        [GeneralRuleId] UNIQUEIDENTIFIER NULL,
        [OtScaleSetId] UNIQUEIDENTIFIER NULL,
        [IsExempt] BIT NOT NULL DEFAULT (0),                        -- miễn chấm công (T13)
        [NightStartMin] INT NOT NULL DEFAULT (1320),                -- khung giờ đêm của pháp nhân (T14)
        [NightEndMin] INT NOT NULL DEFAULT (360),
        [IsBeforeJoined] BIT NOT NULL,
        [IsAfterStopped] BIT NOT NULL,
        [IsEmployed] BIT NOT NULL,
        [IsHoliday] BIT NOT NULL,
        [IsRequiredDay] BIT NOT NULL,           -- có ca và mẫu ngày bắt buộc đi làm
        [CanBeAbsent] BIT NOT NULL,             -- đang có hợp đồng + bắt buộc đi làm + không phải lễ: điều kiện của Vắng và công thường
        [HasPeriods] BIT NOT NULL,              -- đang có hợp đồng + có ca: ngày có period để tính
        [OtDayType] NVARCHAR(10) NOT NULL,      -- loại ngày để tra bộ hệ số OT: Holiday | Weekend (ngày không bắt buộc) | Workday
        [ContextStatus] NVARCHAR(30) NULL,      -- BeforeJoinedDate | AfterStoppedDate | NoSchedule
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    -- ---------------------------------------------------------------- Bảng NGUỒN (0177): dữ liệu nhân viên thô mà phase lấy vào cần.
    -- Tính công thật: sp_Ta_Timecard_Src_<Phase> điền ngay trước phase. Giả lập: thủ tục giả lập điền từ đầu vào.
    CREATE TABLE #DaySrc (                      -- Context: từng ngày đã resolve
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [PeriodId] UNIQUEIDENTIFIER NULL,
        [PeriodStatus] NVARCHAR(20) NULL,
        [ScheduleSource] NVARCHAR(20) NOT NULL,
        [DailyPatternId] UNIQUEIDENTIFIER NULL,
        [ShiftId] UNIQUEIDENTIFIER NULL,
        [ResolvedDayType] NVARCHAR(10) NULL,    -- Workday | Weekend | Holiday của lịch (NULL = không có lịch)
        [HolidayName] NVARCHAR(200) NULL,
        [RequiredOneShift] BIT NOT NULL,
        [HasEmployment] BIT NOT NULL,
        [IsBeforeJoined] BIT NOT NULL,
        [IsAfterStopped] BIT NOT NULL,
        [OverrideLogRuleId] UNIQUEIDENTIFIER NULL,          -- quy tắc thay thế của đổi ca theo ngày (NULL = theo ca)
        [OverrideLateEarlyRuleId] UNIQUEIDENTIFIER NULL,
        [OverrideGeneralRuleId] UNIQUEIDENTIFIER NULL,
        [ProfileIsExempt] BIT NOT NULL DEFAULT (0),         -- hồ sơ chấm công của nhân viên miễn chấm công
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #LateEarlySrc (                -- Allowance: Σ phút của đơn vào trễ / ra sớm đã duyệt theo ngày
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LateInMinutes] INT NOT NULL,
        [EarlyOutMinutes] INT NOT NULL);
    CREATE CLUSTERED INDEX [IX_LateEarlySrc] ON #LateEarlySrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #LeaveSrc (                    -- Leave: khoảng nghỉ đã duyệt
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LeaveRequestId] UNIQUEIDENTIFIER NULL,
        [LeaveTypeId] UNIQUEIDENTIFIER NOT NULL,
        [Unit] NVARCHAR(10) NOT NULL,           -- Day | HalfDay | Hour
        [HalfDaySession] NVARCHAR(2) NULL,      -- AM | PM khi HalfDay
        [StartAt] DATETIME2(0) NOT NULL,
        [EndAt] DATETIME2(0) NOT NULL);
    CREATE CLUSTERED INDEX [IX_LeaveSrc] ON #LeaveSrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #MissionSrc (                  -- Mission: khoảng công tác đã duyệt
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [MissionRequestId] UNIQUEIDENTIFIER NULL,
        [Unit] NVARCHAR(10) NOT NULL,           -- Hour | HalfDay | Day | MultiDay
        [HalfDaySession] NVARCHAR(2) NULL,
        [StartAt] DATETIME2(0) NOT NULL,
        [EndAt] DATETIME2(0) NOT NULL);
    CREATE CLUSTERED INDEX [IX_MissionSrc] ON #MissionSrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #LogSrc (                      -- Logs: log đang hiệu lực, chưa lọc theo cửa sổ
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LogTime] DATETIME2(0) NOT NULL,
        [IsOutOfZone] BIT NOT NULL,
        [Source] NVARCHAR(20) NOT NULL,
        [LogId] UNIQUEIDENTIFIER NOT NULL);
    CREATE CLUSTERED INDEX [IX_LogSrc] ON #LogSrc ([EmployeeId], [LogTime]);

    CREATE TABLE #OtSrc (                       -- OtIntervals: đơn OT đã duyệt
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [OtRequestId] UNIQUEIDENTIFIER NOT NULL,
        [Mode] NVARCHAR(10) NOT NULL,           -- TimeRange | ByHour
        [StartAt] DATETIME2(0) NULL,
        [EndAt] DATETIME2(0) NULL,
        [BeforeNonOtHours] DECIMAL(5, 2) NULL,
        [CenterNonOtHours] DECIMAL(5, 2) NULL,
        [AfterNonOtHours] DECIMAL(5, 2) NULL,
        [Compensation] NVARCHAR(10) NOT NULL,   -- Pay | CompOff
        [CreatedAtUtc] DATETIME2 NOT NULL);     -- thứ tự ưu tiên khi chồng lấn
    CREATE CLUSTERED INDEX [IX_OtSrc] ON #OtSrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #Period (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [PStart] DATETIME2(0) NOT NULL,
        [PEnd] DATETIME2(0) NOT NULL,
        [PeriodMinutes] INT NOT NULL,
        [IsWorking] BIT NOT NULL,
        [IsRequired] BIT NOT NULL,
        [UseForCardCount] BIT NOT NULL,
        [OtIndex] TINYINT NOT NULL,
        [AutoApproveOt] BIT NOT NULL,
        [IsReqNonOt] BIT NOT NULL,              -- period làm việc, bắt buộc, không phải OT
        [IsCardPeriod] BIT NOT NULL,            -- period làm việc, dùng quy công, không phải OT
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq]));

    CREATE TABLE #DayBound (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [ReqStart] DATETIME2(0) NULL,           -- đầu / cuối các period bắt buộc
        [ReqEnd] DATETIME2(0) NULL,
        [NonOtStart] DATETIME2(0) NULL,         -- giờ vào / ra ca (không gồm period OT)
        [NonOtEnd] DATETIME2(0) NULL,
        [CenterOtStart] DATETIME2(0) NULL,      -- period OT nằm trong giờ ca (T25)
        [CenterOtEnd] DATETIME2(0) NULL,
        [ReqMinutes] INT NOT NULL DEFAULT (0),
        [CardDenMinutes] INT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #Allow (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [AllowLate] INT NOT NULL DEFAULT (0),
        [AllowEarly] INT NOT NULL DEFAULT (0),
        [BasedOnShiftEndPoints] BIT NOT NULL DEFAULT (1),
        [ApplyOnHoliday] BIT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #LeaveInt (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LeaveRequestId] UNIQUEIDENTIFIER NULL,
        [Unit] NVARCHAR(10) NULL,
        [PayType] NVARCHAR(20) NOT NULL,        -- Paid | Unpaid | SocialInsurance
        [LStart] DATETIME2(0) NOT NULL,
        [LEnd] DATETIME2(0) NOT NULL);

    CREATE TABLE #MissionInt (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [MissionRequestId] UNIQUEIDENTIFIER NULL,
        [MStart] DATETIME2(0) NOT NULL,
        [MEnd] DATETIME2(0) NOT NULL);

    CREATE TABLE #LogWindow (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [MinIn] DATETIME2(0) NOT NULL,
        [MaxIn] DATETIME2(0) NOT NULL,
        [MinOut] DATETIME2(0) NOT NULL,
        [MaxOut] DATETIME2(0) NOT NULL,
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #RawLog (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [T] DATETIME2(0) NOT NULL,
        [IsOutOfZone] BIT NOT NULL,
        [Source] NVARCHAR(20) NOT NULL,
        [LogId] UNIQUEIDENTIFIER NOT NULL);
    CREATE CLUSTERED INDEX [IX_RawLog] ON #RawLog ([EmployeeId], [WorkDate], [T]);

    CREATE TABLE #LogPair (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [ActualIn] DATETIME2(0) NULL,
        [ActualOut] DATETIME2(0) NULL,
        [IsValid] BIT NOT NULL DEFAULT (0),     -- đủ vào + ra và ra sau vào: chỉ cặp hợp lệ mới được dùng để nhận diện có mặt
        [IsSynthetic] BIT NOT NULL DEFAULT (0), -- cặp giả của ngày miễn chấm công (T13): không báo FirstIn / LastOut
        [PairStatus] NVARCHAR(20) NULL,         -- NULL | MissingIn | MissingOut | MissingInOut
        [HasOutOfZoneLog] BIT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #OtInt (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [OtRequestId] UNIQUEIDENTIFIER NULL,    -- NULL = period tự duyệt OT
        [Compensation] NVARCHAR(10) NOT NULL,   -- Pay | CompOff
        [FStart] DATETIME2(0) NOT NULL,         -- đăng ký ∩ log ∩ period
        [FEnd] DATETIME2(0) NOT NULL,
        [RawMinutes] INT NOT NULL,
        [NightRawMinutes] INT NOT NULL DEFAULT (0),
        [Bucket] TINYINT NULL,                  -- mức OT 1..10; NULL = không tra được hệ số
        [RatePercent] DECIMAL(7, 2) NULL);
    CREATE CLUSTERED INDEX [IX_OtInt] ON #OtInt ([EmployeeId], [WorkDate], [PeriodSeq], [FStart]);

    CREATE TABLE #TimePoint (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [T] DATETIME2(0) NOT NULL,
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq], [T]));

    CREATE TABLE #Seg (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [SegStart] DATETIME2(0) NOT NULL,
        [SegEnd] DATETIME2(0) NOT NULL,
        [SegMinutes] INT NOT NULL,
        [HasPaid] BIT NOT NULL DEFAULT (0),
        [HasSI] BIT NOT NULL DEFAULT (0),
        [HasUnpaid] BIT NOT NULL DEFAULT (0),
        [HasMission] BIT NOT NULL DEFAULT (0),
        [HasInOut] BIT NOT NULL DEFAULT (0),
        [HasOt] BIT NOT NULL DEFAULT (0),
        [SegType] NVARCHAR(10) NULL,            -- Break | Leave | Mission | Working | Absent | Outside
        [LeavePay] NVARCHAR(20) NULL,
        [HasOverlapConflict] BIT NOT NULL DEFAULT (0),
        [NightMinutes] INT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq], [SegStart]));

    CREATE TABLE #PeriodCalc (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [PeriodMinutes] INT NOT NULL,
        [WorkMinutes] INT NOT NULL DEFAULT (0),
        [WorkNonOtMinutes] INT NOT NULL DEFAULT (0),
        [WorkCardMinutes] INT NOT NULL DEFAULT (0),
        [PaidMinutes] INT NOT NULL DEFAULT (0),
        [SiMinutes] INT NOT NULL DEFAULT (0),
        [UnpaidMinutes] INT NOT NULL DEFAULT (0),
        [MissionMinutes] INT NOT NULL DEFAULT (0),
        [AbsentMinutes] INT NOT NULL DEFAULT (0),
        [AbsentCardMinutes] INT NOT NULL DEFAULT (0),
        [RawLogMinutes] INT NOT NULL DEFAULT (0),
        [NightMinutes] INT NOT NULL DEFAULT (0),
        [NightNonOtMinutes] INT NOT NULL DEFAULT (0),
        [LateMinutes] INT NOT NULL DEFAULT (0),         -- vắng trước giờ vào (T12)
        [EarlyMinutes] INT NOT NULL DEFAULT (0),        -- vắng sau giờ ra (T12)
        [HasOverlapConflict] BIT NOT NULL DEFAULT (0),
        [IsBalanced] BIT NOT NULL DEFAULT (1),
        [BalanceDiff] INT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq]));

    CREATE TABLE #OtResult (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [OtRequestId] UNIQUEIDENTIFIER NULL,
        [Compensation] NVARCHAR(10) NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [OtIndex] TINYINT NULL,                 -- mức OT được xếp
        [RatePercent] DECIMAL(7, 2) NULL,       -- hệ số của mức đó (quy đổi nghỉ bù nhân hệ số — quyết định 2026-12-05)
        [RawMinutes] INT NOT NULL,
        [RealMinutes] INT NOT NULL,
        [ApprovedMinutes] INT NOT NULL);

    CREATE TABLE #DayNote (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [Note] NVARCHAR(200) NOT NULL);         -- phase nào cũng ghi được; Finalize gộp vào DebugNote

    -- Mọi cột kết quả của ngày không nằm ở #Day; một dòng cho mỗi dòng #Day, mặc định 0.
    CREATE TABLE #DayCalc (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [FirstIn] DATETIME2(0) NULL,
        [LastOut] DATETIME2(0) NULL,
        [LogPairsJson] NVARCHAR(2000) NULL,
        [RequiredMinutes] INT NOT NULL DEFAULT (0),
        [RawLogMinutes] INT NOT NULL DEFAULT (0),
        [WorkMinutes] INT NOT NULL DEFAULT (0),             -- trước làm tròn: mọi đoạn Working
        [WorkNonOtMinutes] INT NOT NULL DEFAULT (0),        -- trước làm tròn: đoạn Working trên period thường
        [WorkCardMinutes] INT NOT NULL DEFAULT (0),         -- đoạn Working trên period quy công
        [WorkingMinutes] INT NOT NULL DEFAULT (0),          -- sau làm tròn (Rounding)
        [NonOtMinutes] INT NOT NULL DEFAULT (0),            -- sau làm tròn (Rounding)
        [PaidLeaveMinutes] INT NOT NULL DEFAULT (0),
        [UnpaidLeaveMinutes] INT NOT NULL DEFAULT (0),
        [SocialInsuranceLeaveMinutes] INT NOT NULL DEFAULT (0),
        [MissionMinutes] INT NOT NULL DEFAULT (0),
        [AbsentMinutes] INT NOT NULL DEFAULT (0),
        [AbsentCardMinutes] INT NOT NULL DEFAULT (0),
        [GraceMinutes] INT NOT NULL DEFAULT (0),            -- phút vắng được châm chước nhờ ngưỡng trễ / sớm (LateEarly)
        [TotalMinutesForCardCount] INT NOT NULL DEFAULT (0),
        [NightMinutes] INT NOT NULL DEFAULT (0),
        [NightNonOtMinutes] INT NOT NULL DEFAULT (0),
        [RealLateMinutes] INT NOT NULL DEFAULT (0),
        [CalculatedLateMinutes] INT NOT NULL DEFAULT (0),
        [RealEarlyMinutes] INT NOT NULL DEFAULT (0),
        [CalculatedEarlyMinutes] INT NOT NULL DEFAULT (0),
        [OtRealMinutes] INT NOT NULL DEFAULT (0),
        [OtApprovedMinutes] INT NOT NULL DEFAULT (0),
        [Ot1Minutes] INT NOT NULL DEFAULT (0),
        [Ot2Minutes] INT NOT NULL DEFAULT (0),
        [Ot3Minutes] INT NOT NULL DEFAULT (0),
        [Ot4Minutes] INT NOT NULL DEFAULT (0),
        [Ot5Minutes] INT NOT NULL DEFAULT (0),
        [Ot6Minutes] INT NOT NULL DEFAULT (0),
        [Ot7Minutes] INT NOT NULL DEFAULT (0),
        [Ot8Minutes] INT NOT NULL DEFAULT (0),
        [Ot9Minutes] INT NOT NULL DEFAULT (0),
        [Ot10Minutes] INT NOT NULL DEFAULT (0),
        [OtCompOffMinutes] INT NOT NULL DEFAULT (0),
        [ShiftCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [WorkingCardCountRaw] DECIMAL(18, 6) NOT NULL DEFAULT (0),  -- trước làm tròn / chặn
        [WorkingCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [LeavePaidCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [LeaveUnpaidCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [LeaveSocialInsuranceCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [MissionCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [AbsentCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [HolidayCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [RecognizedCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [IsInvalidBalance] BIT NOT NULL DEFAULT (0),
        [HasOverlapConflict] BIT NOT NULL DEFAULT (0),
        [HasOutOfZoneLog] BIT NOT NULL DEFAULT (0),
        [CalculationStatus] NVARCHAR(30) NULL,
        [DebugNote] NVARCHAR(1000) NULL,
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    -- ---------------------------------------------------------------- Đầu vào JSON (biến bảng: bảng tạm chỉ là hợp đồng giữa các phase)
    DECLARE @Punch TABLE ([Seq] INT NOT NULL PRIMARY KEY, [Minute] INT NULL, [OutOfZone] BIT NULL, [OutOfZoneRaw] NVARCHAR(10) NULL);
    DECLARE @Leave TABLE ([Seq] INT NOT NULL PRIMARY KEY, [LeaveTypeId] UNIQUEIDENTIFIER NULL, [Unit] NVARCHAR(10) NULL,
                          [HalfDaySession] NVARCHAR(2) NULL, [StartMinute] INT NULL, [EndMinute] INT NULL,
                          [StartRaw] NVARCHAR(20) NULL, [EndRaw] NVARCHAR(20) NULL);
    DECLARE @Mission TABLE ([Seq] INT NOT NULL PRIMARY KEY, [Unit] NVARCHAR(10) NULL, [HalfDaySession] NVARCHAR(2) NULL,
                            [StartMinute] INT NULL, [EndMinute] INT NULL, [StartRaw] NVARCHAR(20) NULL, [EndRaw] NVARCHAR(20) NULL);
    DECLARE @Ot TABLE ([Seq] INT NOT NULL PRIMARY KEY, [Mode] NVARCHAR(10) NULL, [StartMinute] INT NULL, [EndMinute] INT NULL,
                       [BeforeHours] DECIMAL(5, 2) NULL, [CenterHours] DECIMAL(5, 2) NULL, [AfterHours] DECIMAL(5, 2) NULL,
                       [BeforeRaw] NVARCHAR(20) NULL, [CenterRaw] NVARCHAR(20) NULL, [AfterRaw] NVARCHAR(20) NULL,
                       [Compensation] NVARCHAR(10) NULL);
    DECLARE @LateIn INT = 0, @EarlyOut INT = 0, @LateInRaw NVARCHAR(20), @EarlyOutRaw NVARCHAR(20);
    DECLARE @Ws NVARCHAR(4) = NCHAR(32) + NCHAR(9) + NCHAR(10) + NCHAR(13);   -- khoảng trắng trước dấu { của JSON

    -- ---------------------------------------------------------------- Kiểm tra đầu vào + phạm vi (fail-closed)
    IF @CurrentUserId IS NOT NULL AND @LegalEntityId IS NOT NULL AND @ShiftId IS NOT NULL AND @InputJson IS NOT NULL
       AND @DayKind IN (N'Required', N'Optional', N'Holiday')
       AND EXISTS (SELECT 1 FROM [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.setup.view', @LegalEntityId))
       -- Ca chung (LegalEntityId NULL) hoặc của đúng pháp nhân; ca ngừng dùng vẫn được giả lập.
       AND EXISTS (SELECT 1 FROM [dbo].[Ta_Shifts] s WHERE s.[Id] = @ShiftId AND (s.[LegalEntityId] IS NULL OR s.[LegalEntityId] = @LegalEntityId))
       AND ISJSON(@InputJson) = 1 AND LEFT(TRIM(@Ws FROM @InputJson), 1) = N'{'
    BEGIN
        -- Danh sách phải là mảng (hoặc vắng / null), lateEarly là object; mọi phần tử của danh sách là object.
        IF NOT EXISTS (SELECT 1 FROM OPENJSON(@InputJson) t
                       WHERE (t.[key] IN (N'punches', N'leaves', N'missions', N'ots') AND t.[type] NOT IN (0, 4))
                          OR (t.[key] = N'lateEarly' AND t.[type] NOT IN (0, 5)))
           AND NOT EXISTS (SELECT 1 FROM OPENJSON(@InputJson, N'$.punches') j WHERE j.[type] <> 5)
           AND NOT EXISTS (SELECT 1 FROM OPENJSON(@InputJson, N'$.leaves') j WHERE j.[type] <> 5)
           AND NOT EXISTS (SELECT 1 FROM OPENJSON(@InputJson, N'$.missions') j WHERE j.[type] <> 5)
           AND NOT EXISTS (SELECT 1 FROM OPENJSON(@InputJson, N'$.ots') j WHERE j.[type] <> 5)
        BEGIN
            -- Giá trị sai kiểu → NULL (TRY_CONVERT) và bị loại ở bước kiểm tra miền dưới đây; cột *Raw giữ chuỗi gốc để phân biệt
            -- "vắng" (được phép) với "sai kiểu" (không được phép).
            INSERT @Punch ([Seq], [Minute], [OutOfZone], [OutOfZoneRaw])
            SELECT CAST(j.[key] AS INT), TRY_CONVERT(INT, JSON_VALUE(j.[value], N'$.minute')),
                   TRY_CONVERT(BIT, JSON_VALUE(j.[value], N'$.outOfZone')), JSON_VALUE(j.[value], N'$.outOfZone')
            FROM OPENJSON(@InputJson, N'$.punches') j;

            INSERT @Leave ([Seq], [LeaveTypeId], [Unit], [HalfDaySession], [StartMinute], [EndMinute], [StartRaw], [EndRaw])
            SELECT CAST(j.[key] AS INT), TRY_CONVERT(UNIQUEIDENTIFIER, JSON_VALUE(j.[value], N'$.leaveTypeId')),
                   JSON_VALUE(j.[value], N'$.unit'), JSON_VALUE(j.[value], N'$.halfDaySession'),
                   TRY_CONVERT(INT, JSON_VALUE(j.[value], N'$.startMinute')), TRY_CONVERT(INT, JSON_VALUE(j.[value], N'$.endMinute')),
                   JSON_VALUE(j.[value], N'$.startMinute'), JSON_VALUE(j.[value], N'$.endMinute')
            FROM OPENJSON(@InputJson, N'$.leaves') j;

            INSERT @Mission ([Seq], [Unit], [HalfDaySession], [StartMinute], [EndMinute], [StartRaw], [EndRaw])
            SELECT CAST(j.[key] AS INT), JSON_VALUE(j.[value], N'$.unit'), JSON_VALUE(j.[value], N'$.halfDaySession'),
                   TRY_CONVERT(INT, JSON_VALUE(j.[value], N'$.startMinute')), TRY_CONVERT(INT, JSON_VALUE(j.[value], N'$.endMinute')),
                   JSON_VALUE(j.[value], N'$.startMinute'), JSON_VALUE(j.[value], N'$.endMinute')
            FROM OPENJSON(@InputJson, N'$.missions') j;

            INSERT @Ot ([Seq], [Mode], [StartMinute], [EndMinute], [BeforeHours], [CenterHours], [AfterHours],
                        [BeforeRaw], [CenterRaw], [AfterRaw], [Compensation])
            SELECT CAST(j.[key] AS INT), JSON_VALUE(j.[value], N'$.mode'),
                   TRY_CONVERT(INT, JSON_VALUE(j.[value], N'$.startMinute')), TRY_CONVERT(INT, JSON_VALUE(j.[value], N'$.endMinute')),
                   TRY_CONVERT(DECIMAL(5, 2), JSON_VALUE(j.[value], N'$.beforeHours')),
                   TRY_CONVERT(DECIMAL(5, 2), JSON_VALUE(j.[value], N'$.centerHours')),
                   TRY_CONVERT(DECIMAL(5, 2), JSON_VALUE(j.[value], N'$.afterHours')),
                   JSON_VALUE(j.[value], N'$.beforeHours'), JSON_VALUE(j.[value], N'$.centerHours'), JSON_VALUE(j.[value], N'$.afterHours'),
                   JSON_VALUE(j.[value], N'$.compensation')
            FROM OPENJSON(@InputJson, N'$.ots') j;

            SELECT @LateInRaw = JSON_VALUE(@InputJson, N'$.lateEarly.lateInMinutes'),
                   @EarlyOutRaw = JSON_VALUE(@InputJson, N'$.lateEarly.earlyOutMinutes');
            SELECT @LateIn = TRY_CONVERT(INT, ISNULL(@LateInRaw, N'0')), @EarlyOut = TRY_CONVERT(INT, ISNULL(@EarlyOutRaw, N'0'));

            IF (SELECT COUNT(*) FROM @Punch) <= 10 AND (SELECT COUNT(*) FROM @Leave) <= 3
               AND (SELECT COUNT(*) FROM @Mission) <= 2 AND (SELECT COUNT(*) FROM @Ot) <= 3
               AND @LateIn >= 0 AND @EarlyOut >= 0
               -- Lần chấm: phút trong 0…2880; cờ ngoài vùng vắng hoặc là bool.
               AND NOT EXISTS (SELECT 1 FROM @Punch p
                               WHERE p.[Minute] IS NULL OR p.[Minute] < 0 OR p.[Minute] > 2880
                                  OR (p.[OutOfZoneRaw] IS NOT NULL AND p.[OutOfZone] IS NULL))
               -- Nghỉ: loại nghỉ dùng được cho pháp nhân (chung hoặc của pháp nhân, đang dùng, cho phép đơn vị này) — như đơn nghỉ thật.
               AND NOT EXISTS (SELECT 1 FROM @Leave l
                               WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_LeaveTypes] t
                                                 WHERE t.[Id] = l.[LeaveTypeId] AND t.[IsActive] = 1
                                                   AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @LegalEntityId)
                                                   AND ((l.[Unit] = N'Day' AND t.[AllowDay] = 1) OR (l.[Unit] = N'HalfDay' AND t.[AllowHalfDay] = 1)
                                                        OR (l.[Unit] = N'Hour' AND t.[AllowHour] = 1)))
                                  OR (l.[Unit] = N'HalfDay' AND ISNULL(l.[HalfDaySession], N'') NOT IN (N'AM', N'PM'))
                                  OR (l.[StartRaw] IS NOT NULL AND (l.[StartMinute] IS NULL OR l.[StartMinute] < 0 OR l.[StartMinute] > 2880))
                                  OR (l.[EndRaw] IS NOT NULL AND (l.[EndMinute] IS NULL OR l.[EndMinute] < 0 OR l.[EndMinute] > 2880))
                                  OR (l.[Unit] = N'Hour' AND (l.[StartMinute] IS NULL OR l.[EndMinute] IS NULL OR l.[EndMinute] <= l.[StartMinute])))
               -- Công tác: Hour / HalfDay giữ giờ nhập nên cần khoảng giờ; Day / MultiDay lấy giờ từ ca.
               AND NOT EXISTS (SELECT 1 FROM @Mission m
                               WHERE ISNULL(m.[Unit], N'') NOT IN (N'Hour', N'HalfDay', N'Day', N'MultiDay')
                                  OR (m.[HalfDaySession] IS NOT NULL AND m.[HalfDaySession] NOT IN (N'AM', N'PM'))
                                  OR (m.[StartRaw] IS NOT NULL AND (m.[StartMinute] IS NULL OR m.[StartMinute] < 0 OR m.[StartMinute] > 2880))
                                  OR (m.[EndRaw] IS NOT NULL AND (m.[EndMinute] IS NULL OR m.[EndMinute] < 0 OR m.[EndMinute] > 2880))
                                  OR (m.[Unit] IN (N'Hour', N'HalfDay')
                                      AND (m.[StartMinute] IS NULL OR m.[EndMinute] IS NULL OR m.[EndMinute] <= m.[StartMinute])))
               -- OT: khoảng giờ hợp lệ (TimeRange) hoặc số giờ không âm (ByHour); hình thức bù Pay | CompOff.
               AND NOT EXISTS (SELECT 1 FROM @Ot o
                               WHERE ISNULL(o.[Compensation], N'') NOT IN (N'Pay', N'CompOff')
                                  OR ISNULL(o.[Mode], N'') NOT IN (N'TimeRange', N'ByHour')
                                  OR (o.[Mode] = N'TimeRange' AND (o.[StartMinute] IS NULL OR o.[EndMinute] IS NULL OR o.[StartMinute] < 0
                                                                   OR o.[EndMinute] > 2880 OR o.[EndMinute] <= o.[StartMinute]))
                                  OR (o.[BeforeRaw] IS NOT NULL AND (o.[BeforeHours] IS NULL OR o.[BeforeHours] < 0))
                                  OR (o.[CenterRaw] IS NOT NULL AND (o.[CenterHours] IS NULL OR o.[CenterHours] < 0))
                                  OR (o.[AfterRaw] IS NOT NULL AND (o.[AfterHours] IS NULL OR o.[AfterHours] < 0)))
                SET @Ok = 1;
        END;
    END;

    IF @Ok = 1
    BEGIN
        -- ------------------------------------------------------------ Bảng nguồn từ tham số (thay cho sp_Ta_Timecard_Src_*)
        INSERT #Emp ([EmployeeId], [FirstStart], [LastEnd], [HasEmploymentRows]) VALUES (@EmployeeId, NULL, NULL, 0);

        INSERT #DaySrc ([EmployeeId], [WorkDate], [LegalEntityId], [BranchId], [OrgUnitId], [PeriodId], [PeriodStatus], [ScheduleSource],
                        [DailyPatternId], [ShiftId], [ResolvedDayType], [HolidayName], [RequiredOneShift], [HasEmployment],
                        [IsBeforeJoined], [IsAfterStopped], [OverrideLogRuleId], [OverrideLateEarlyRuleId], [OverrideGeneralRuleId], [ProfileIsExempt])
        VALUES (@EmployeeId, @WorkDate, @LegalEntityId, NULL, NULL, NULL, NULL, N'Simulation',
                NEWID(), @ShiftId,
                CASE WHEN @DayKind = N'Holiday' THEN N'Holiday' ELSE N'Workday' END,
                CASE WHEN @DayKind = N'Holiday' THEN N'Ngày lễ (giả lập)' END,
                CASE WHEN @DayKind = N'Optional' THEN 0 ELSE 1 END, 1,
                0, 0, NULL, NULL, NULL, 0);

        IF @LateIn > 0 OR @EarlyOut > 0
            INSERT #LateEarlySrc ([EmployeeId], [WorkDate], [LateInMinutes], [EarlyOutMinutes]) VALUES (@EmployeeId, @WorkDate, @LateIn, @EarlyOut);

        INSERT #LeaveSrc ([EmployeeId], [WorkDate], [LeaveRequestId], [LeaveTypeId], [Unit], [HalfDaySession], [StartAt], [EndAt])
        SELECT @EmployeeId, @WorkDate, NEWID(), l.[LeaveTypeId], l.[Unit], CASE WHEN l.[Unit] = N'HalfDay' THEN l.[HalfDaySession] END,
               DATEADD(MINUTE, ISNULL(l.[StartMinute], 0), @Day0), DATEADD(MINUTE, ISNULL(l.[EndMinute], 0), @Day0)
        FROM @Leave l;

        INSERT #MissionSrc ([EmployeeId], [WorkDate], [MissionRequestId], [Unit], [HalfDaySession], [StartAt], [EndAt])
        SELECT @EmployeeId, @WorkDate, NEWID(), m.[Unit], m.[HalfDaySession],
               DATEADD(MINUTE, ISNULL(m.[StartMinute], 0), @Day0), DATEADD(MINUTE, ISNULL(m.[EndMinute], 0), @Day0)
        FROM @Mission m;

        -- Hợp đồng #LogSrc: chỉ log đang hiệu lực trong khoảng −1 … +3 ngày — phút 0…2880 của ngày công thoả theo cấu trúc.
        INSERT #LogSrc ([EmployeeId], [LogTime], [IsOutOfZone], [Source], [LogId])
        SELECT @EmployeeId, DATEADD(MINUTE, p.[Minute], @Day0), ISNULL(p.[OutOfZone], 0), N'Simulation', NEWID()
        FROM @Punch p;

        INSERT #OtSrc ([EmployeeId], [WorkDate], [OtRequestId], [Mode], [StartAt], [EndAt], [BeforeNonOtHours], [CenterNonOtHours],
                       [AfterNonOtHours], [Compensation], [CreatedAtUtc])
        SELECT @EmployeeId, @WorkDate, NEWID(), o.[Mode],
               CASE WHEN o.[Mode] = N'TimeRange' THEN DATEADD(MINUTE, o.[StartMinute], @Day0) END,
               CASE WHEN o.[Mode] = N'TimeRange' THEN DATEADD(MINUTE, o.[EndMinute], @Day0) END,
               CASE WHEN o.[Mode] = N'ByHour' THEN o.[BeforeHours] END,
               CASE WHEN o.[Mode] = N'ByHour' THEN o.[CenterHours] END,
               CASE WHEN o.[Mode] = N'ByHour' THEN o.[AfterHours] END,
               o.[Compensation],
               DATEADD(SECOND, o.[Seq], CAST('20260101' AS DATETIME2))   -- thứ tự trong mảng = thứ tự tạo đơn
        FROM @Ot o;

        -- ------------------------------------------------------------ Phase: đúng thứ tự của sp_Ta_Timecard_Calculate, không Src_*
        EXEC [dbo].[sp_Ta_Timecard_Calc_Context] @LegalEntityId, @WorkDate, @WorkDate;
        INSERT #DayCalc ([EmployeeId], [WorkDate]) SELECT d.[EmployeeId], d.[WorkDate] FROM #Day d;

        EXEC [dbo].[sp_Ta_Timecard_Calc_Periods] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Allowance] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Leave] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Mission] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Logs] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_OtIntervals] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Timeline] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Night] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_PeriodCalc] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_LateEarly] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_OtBuckets] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_HolidayCard] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_CardCount] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Rounding] @LegalEntityId, @WorkDate, @WorkDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Finalize] @LegalEntityId, @WorkDate, @WorkDate;
    END;

    -- ---------------------------------------------------------------- Result set 1: DailyResult (= sp_Ta_Timecard_Calculate)
    SELECT d.[EmployeeId], d.[WorkDate], d.[LegalEntityId], d.[OrgUnitId], d.[BranchId], d.[PeriodId], d.[PeriodStatus],
           d.[DailyPatternId], d.[ShiftId], d.[ShiftName], d.[DayType], d.[HolidayName],
           c.[FirstIn], c.[LastOut], c.[LogPairsJson],
           c.[RequiredMinutes], c.[RawLogMinutes], c.[WorkingMinutes], c.[NonOtMinutes],
           c.[PaidLeaveMinutes] + c.[UnpaidLeaveMinutes] + c.[SocialInsuranceLeaveMinutes] AS [LeaveMinutes],
           c.[PaidLeaveMinutes], c.[UnpaidLeaveMinutes], c.[SocialInsuranceLeaveMinutes], c.[MissionMinutes], c.[AbsentMinutes],
           c.[TotalMinutesForCardCount], c.[NightMinutes], c.[NightNonOtMinutes],
           c.[RealLateMinutes], c.[CalculatedLateMinutes], c.[RealEarlyMinutes], c.[CalculatedEarlyMinutes],
           c.[OtRealMinutes], c.[OtApprovedMinutes],
           c.[Ot1Minutes], c.[Ot2Minutes], c.[Ot3Minutes], c.[Ot4Minutes], c.[Ot5Minutes],
           c.[Ot6Minutes], c.[Ot7Minutes], c.[Ot8Minutes], c.[Ot9Minutes], c.[Ot10Minutes], c.[OtCompOffMinutes],
           c.[ShiftCardCount], c.[WorkingCardCount], c.[LeavePaidCardCount], c.[LeaveUnpaidCardCount], c.[LeaveSocialInsuranceCardCount],
           c.[MissionCardCount], c.[AbsentCardCount], c.[HolidayCardCount], c.[RecognizedCardCount],
           c.[CalculationStatus], c.[DebugNote], c.[HasOverlapConflict], c.[HasOutOfZoneLog]
    FROM #Day d
    JOIN #DayCalc c ON c.[EmployeeId] = d.[EmployeeId] AND c.[WorkDate] = d.[WorkDate]
    ORDER BY d.[WorkDate], d.[EmployeeId];

    -- ---------------------------------------------------------------- Result set 2: OtRequestResult (= sp_Ta_Timecard_Calculate)
    SELECT o.[EmployeeId], o.[WorkDate], o.[OtRequestId], o.[Compensation], o.[PeriodSeq], o.[OtIndex], o.[RatePercent],
           o.[RawMinutes], o.[RealMinutes], o.[ApprovedMinutes]
    FROM #OtResult o
    ORDER BY o.[WorkDate], o.[EmployeeId], o.[PeriodSeq];

    -- ---------------------------------------------------------------- Result set debug: chỉ PeriodCalculation + Timeline
    IF @IsDebug = 1
    BEGIN
        SELECT c.[EmployeeId], c.[WorkDate], c.[PeriodSeq], p.[PStart], p.[PEnd], p.[IsWorking], p.[IsRequired], p.[UseForCardCount], p.[OtIndex],
               c.[PeriodMinutes], c.[WorkMinutes], c.[WorkNonOtMinutes], c.[WorkCardMinutes], c.[PaidMinutes], c.[SiMinutes], c.[UnpaidMinutes],
               c.[MissionMinutes], c.[AbsentMinutes], c.[RawLogMinutes], c.[NightMinutes], c.[NightNonOtMinutes], c.[LateMinutes], c.[EarlyMinutes],
               c.[IsBalanced], c.[BalanceDiff]
        FROM #PeriodCalc c
        JOIN #Period p ON p.[EmployeeId] = c.[EmployeeId] AND p.[WorkDate] = c.[WorkDate] AND p.[PeriodSeq] = c.[PeriodSeq]
        ORDER BY c.[WorkDate], c.[EmployeeId], c.[PeriodSeq];                                           -- PeriodCalculation

        SELECT s.[EmployeeId], s.[WorkDate], s.[PeriodSeq], s.[SegStart], s.[SegEnd], s.[SegMinutes], s.[SegType], s.[LeavePay],
               s.[HasPaid], s.[HasSI], s.[HasUnpaid], s.[HasMission], s.[HasInOut], s.[HasOt], s.[HasOverlapConflict], s.[NightMinutes]
        FROM #Seg s ORDER BY s.[WorkDate], s.[EmployeeId], s.[SegStart], s.[PeriodSeq];                 -- Timeline
    END;
END;
GO

PRINT '--- Migration 20261206_0178 completed ---';
GO
