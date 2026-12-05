-- =========================================================================
-- DỮ LIỆU MẪU TA (Chấm công & Nghỉ phép) — CHỈ DÙNG CHO DB DEV / DEMO, KHÔNG PHẢI MIGRATION
-- Phạm vi: gói TA-1 (thiết lập + lịch). Chạy lại được: mọi bản ghi kiểm tra tồn tại theo mã / theo đối tượng.
-- Phụ thuộc: migration 20261204_0098..0100, 20261205_0101; dữ liệu demo tổ chức SHD_CORP / SHD_EDU / SHD_ACADEMY.
-- Chạy:  sqlcmd -S localhost -E -d ShdOneErpDb -I -b -f 65001 -i database\scripts\seed-ta-sample-data.sql
-- Ghi chú: ngày lễ nằm ở lịch riêng TA_DEMO_VN (gắn cho SHD_EDU), tên có hậu tố "(mẫu)" — không sửa lịch VN_DEFAULT.
-- =========================================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;

BEGIN TRAN;

DECLARE @CORP UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Org_LegalEntities] WHERE [Code] = N'SHD_CORP');
DECLARE @EDU  UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Org_LegalEntities] WHERE [Code] = N'SHD_EDU');
DECLARE @ACA  UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Org_LegalEntities] WHERE [Code] = N'SHD_ACADEMY');
IF @EDU IS NULL THROW 50001, N'Không tìm thấy pháp nhân SHD_EDU — DB chưa có dữ liệu demo tổ chức.', 1;

DECLARE @LeMap TABLE ([LeCode] NVARCHAR(50) NOT NULL PRIMARY KEY, [Id] UNIQUEIDENTIFIER NULL);
INSERT @LeMap VALUES (N'', NULL), (N'SHD_CORP', @CORP), (N'SHD_EDU', @EDU), (N'SHD_ACADEMY', @ACA);

-- ------------------------------------------------------------------ 1. Quy tắc log
INSERT [dbo].[Ta_LogRules] ([LegalEntityId],[Code],[Name],[BeforeTimeInMinutes],[AfterTimeInMinutes],[BeforeTimeOutMinutes],[AfterTimeOutMinutes],[RejectDuplicateWithinMinutes])
SELECT m.[Id], v.[Code], v.[Name], v.[BI], v.[AI], v.[BO], v.[AO], v.[Dup]
FROM (VALUES
    (N'',        N'LOG_STD',    N'Quy tắc log chuẩn',                 120, 240, 240, 360, 1),
    (N'',        N'LOG_STRICT', N'Log chặt (±60 phút quanh ca)',       60,  60,  60, 120, 1),
    (N'',        N'LOG_FLEX',   N'Log linh hoạt (cả ngày)',           360, 720, 720, 720, 2),
    (N'SHD_EDU', N'LOG_EDU',    N'Log khối giáo dục (ca tối dài)',    120, 300, 300, 480, 1),
    (N'SHD_EDU', N'LOG_GUARD',  N'Log bảo vệ ca 24h',                 120, 720, 720, 240, 5)
) v([LeCode],[Code],[Name],[BI],[AI],[BO],[AO],[Dup])
JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_LogRules] x WHERE x.[Code] = v.[Code]);

-- ------------------------------------------------------------------ 2. Quy tắc trễ / sớm
INSERT [dbo].[Ta_LateEarlyRules] ([LegalEntityId],[Code],[Name],[AllowLateInMinutes],[AllowEarlyOutMinutes],[BasedOnShiftEndPoints],[ApplyOnHoliday])
SELECT m.[Id], v.[Code], v.[Name], v.[Late], v.[Early], v.[Ends], v.[Hol]
FROM (VALUES
    (N'',         N'LE_0',          N'Không miễn trừ',                      0,  0, 1, 0),
    (N'',         N'LE_5',          N'Miễn trừ 5 phút',                     5,  5, 1, 0),
    (N'',         N'LE_10',         N'Miễn trừ 10 phút',                   10, 10, 1, 0),
    (N'SHD_CORP', N'LE_CORP_15',    N'Miễn trừ 15 phút (Tập đoàn)',        15, 15, 1, 0),
    (N'SHD_EDU',  N'LE_TEACHER_15', N'Giáo viên — miễn trừ 15 phút',       15, 10, 1, 1),
    (N'SHD_EDU',  N'LE_EDU_PERIOD', N'Tính trễ theo từng period (khối VP)', 5,  5, 0, 0)
) v([LeCode],[Code],[Name],[Late],[Early],[Ends],[Hol])
JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_LateEarlyRules] x WHERE x.[Code] = v.[Code]);

-- ------------------------------------------------------------------ 3. Quy tắc chung (quy công, làm tròn, OT)
INSERT [dbo].[Ta_GeneralRules] ([LegalEntityId],[Code],[Name],[WorkingRoundingMinutes],[WorkingRoundingFormula],[CardCountDecimals],[CardCountRoundingFormula],
                                [HalfCardCountRounding],[OtMinimumMinutes],[OtBlockMinutes],[OtRoundingFormula],[CardCountMode],[CardCountThresholdsJson],[CardCountIfMissingLog])
SELECT m.[Id], v.[Code], v.[Name], v.[WR], v.[WRF], v.[Dec], v.[CRF], v.[Half], v.[OtMin], v.[OtBlk], v.[OtRF], v.[Mode], v.[Json], v.[Miss]
FROM (VALUES
    (N'',        N'GR_RATIO',    N'Quy công theo tỷ lệ',                    0, 1, 2, 1, 0,  0,  0, 2, N'Ratio',         NULL, NULL),
    (N'',        N'GR_TH',       N'Quy công theo ngưỡng',                   0, 1, 2, 1, 0,  0,  0, 2, N'Threshold',     N'[{"minMinutes":240,"cardCount":0.5},{"minMinutes":420,"cardCount":1}]', NULL),
    (N'',        N'GR_HALF',     N'Quy công làm tròn nửa công',            15, 2, 1, 2, 1, 30, 15, 2, N'HalfStep',      NULL, NULL),
    (N'',        N'GR_PRESENCE', N'Có mặt là đủ công (quản lý, linh hoạt)', 0, 1, 0, 1, 0,  0,  0, 2, N'PresenceFixed', NULL, 1.0),
    (N'',        N'GR_OT30',     N'Tỷ lệ, OT tối thiểu 30 phút, khối 30',   5, 2, 2, 1, 0, 30, 30, 2, N'Ratio',         NULL, NULL),
    (N'SHD_EDU', N'GR_EDU_TH',   N'Giáo dục — ngưỡng 3 bậc',                5, 2, 2, 1, 0, 60, 30, 2, N'Threshold',     N'[{"minMinutes":120,"cardCount":0.25},{"minMinutes":240,"cardCount":0.5},{"minMinutes":420,"cardCount":1}]', 0.5)
) v([LeCode],[Code],[Name],[WR],[WRF],[Dec],[CRF],[Half],[OtMin],[OtBlk],[OtRF],[Mode],[Json],[Miss])
JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_GeneralRules] x WHERE x.[Code] = v.[Code]);

-- ------------------------------------------------------------------ 4. Bộ hệ số OT
INSERT [dbo].[Ta_OtScaleSets] ([Id],[LegalEntityId],[Code],[Name])
SELECT NEWID(), m.[Id], v.[Code], v.[Name]
FROM (VALUES
    (N'',            N'OT_VN',      N'Hệ số OT theo luật VN'),
    (N'',            N'OT_FLAT',    N'OT đồng hạng 150%'),
    (N'SHD_EDU',     N'OT_EDU',     N'Hệ số OT khối giáo dục (đủ ngày/đêm)'),
    (N'SHD_ACADEMY', N'OT_ACADEMY', N'Hệ số OT Học viện')
) v([LeCode],[Code],[Name])
JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_OtScaleSets] x WHERE x.[Code] = v.[Code]);

INSERT [dbo].[Ta_OtScaleLines] ([Id],[OtScaleSetId],[OtIndex],[Name],[DayType],[IsNight],[RatePercent])
SELECT NEWID(), s.[Id], v.[Idx], v.[Name], v.[DayType], v.[Night], v.[Rate]
FROM (VALUES
    (N'OT_VN', 1, N'OT ngày thường', N'Workday', 0, 150), (N'OT_VN', 2, N'OT ngày nghỉ', N'Weekend', 0, 200),
    (N'OT_VN', 3, N'OT ngày lễ', N'Holiday', 0, 300),     (N'OT_VN', 4, N'OT đêm ngày thường', N'Workday', 1, 210),
    (N'OT_VN', 5, N'OT đêm ngày nghỉ', N'Weekend', 1, 270), (N'OT_VN', 6, N'OT đêm ngày lễ', N'Holiday', 1, 390),
    (N'OT_FLAT', 1, N'OT mọi ngày', N'Workday', 0, 150),  (N'OT_FLAT', 2, N'OT cuối tuần', N'Weekend', 0, 150),
    (N'OT_FLAT', 3, N'OT lễ', N'Holiday', 0, 150),
    (N'OT_EDU', 1, N'OT ngày thường', N'Workday', 0, 150), (N'OT_EDU', 2, N'OT cuối tuần', N'Weekend', 0, 200),
    (N'OT_EDU', 3, N'OT ngày lễ', N'Holiday', 0, 300),    (N'OT_EDU', 4, N'OT tối ngày thường', N'Workday', 1, 210),
    (N'OT_EDU', 5, N'OT tối cuối tuần', N'Weekend', 1, 270), (N'OT_EDU', 6, N'OT tối ngày lễ', N'Holiday', 1, 390),
    (N'OT_ACADEMY', 1, N'OT ngày thường', N'Workday', 0, 150), (N'OT_ACADEMY', 2, N'OT ngày nghỉ', N'Weekend', 0, 200),
    (N'OT_ACADEMY', 3, N'OT ngày lễ', N'Holiday', 0, 300)
) v([Set],[Idx],[Name],[DayType],[Night],[Rate])
JOIN [dbo].[Ta_OtScaleSets] s ON s.[Code] = v.[Set]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_OtScaleLines] x WHERE x.[OtScaleSetId] = s.[Id] AND x.[OtIndex] = v.[Idx]);

-- ------------------------------------------------------------------ 5. Ca làm việc + period
DECLARE @Shift TABLE ([Code] NVARCHAR(50) PRIMARY KEY, [LeCode] NVARCHAR(50), [Name] NVARCHAR(200), [Descr] NVARCHAR(500), [Card] DECIMAL(5,3),
                      [Log] NVARCHAR(50), [LateEarly] NVARCHAR(50), [General] NVARCHAR(50), [Ot] NVARCHAR(50), [Exempt] BIT);
INSERT @Shift VALUES
    (N'HC',         N'',         N'Ca hành chính',               N'08:00–17:30, nghỉ trưa 12:00–13:30, OT sau ca tới 20:00', 1,   N'LOG_STD',    N'LE_10',         N'GR_RATIO',    N'OT_VN',   0),
    (N'HC_SANG',    N'',         N'Nửa ca sáng',                 N'08:00–12:00',                        0.5, N'LOG_STD',    N'LE_10',         N'GR_RATIO',    NULL,       0),
    (N'HC_CHIEU',   N'',         N'Nửa ca chiều',                N'13:30–17:30',                        0.5, N'LOG_STD',    N'LE_10',         N'GR_RATIO',    NULL,       0),
    (N'HC_T7',      N'',         N'Sáng thứ 7',                  N'08:00–12:00 thứ 7',                  0.5, N'LOG_STD',    N'LE_10',         N'GR_RATIO',    N'OT_VN',   0),
    (N'CA1',        N'',         N'Ca 1 (06:00–14:00)',          N'Ca sáng, OT tới 16:00',              1,   N'LOG_STRICT', N'LE_5',          N'GR_HALF',     N'OT_VN',   0),
    (N'CA2',        N'',         N'Ca 2 (14:00–22:00)',          N'Ca chiều, OT đêm tới 24:00',         1,   N'LOG_STRICT', N'LE_5',          N'GR_HALF',     N'OT_VN',   0),
    (N'CA3',        N'',         N'Ca 3 (22:00–06:00)',          N'Ca đêm qua ngày',                    1,   N'LOG_STRICT', N'LE_5',          N'GR_HALF',     N'OT_VN',   0),
    (N'LINH_HOAT',  N'',         N'Ca linh hoạt',                N'Có mặt trong khung 07:00–20:00 là đủ công', 1, N'LOG_FLEX', N'LE_0',        N'GR_PRESENCE', NULL,       0),
    (N'MIEN_CC',    N'',         N'Miễn chấm công',              N'Ban giám đốc / nhân sự đi thị trường', 1, N'LOG_FLEX',  N'LE_0',          N'GR_PRESENCE', NULL,       1),
    (N'GV_CA_NGAY', N'SHD_EDU',  N'Giáo viên — ca ngày',         N'07:30–17:00, dạy tối OT 18:00–21:00', 1,  N'LOG_EDU',    N'LE_TEACHER_15', N'GR_EDU_TH',   N'OT_EDU',  0),
    (N'GV_TOI',     N'SHD_EDU',  N'Giáo viên — ca tối',          N'18:00–21:00',                        0.5, N'LOG_EDU',    N'LE_TEACHER_15', N'GR_EDU_TH',   NULL,       0),
    (N'GV_CUOI_TUAN', N'SHD_EDU', N'Giáo viên — lớp cuối tuần',  N'08:00–11:30 và 14:00–17:30',         1,   N'LOG_EDU',    N'LE_TEACHER_15', N'GR_EDU_TH',   N'OT_EDU',  0),
    (N'VP_EDU',     N'SHD_EDU',  N'Văn phòng khối giáo dục',     N'08:30–17:30, tính trễ theo period',  1,   N'LOG_EDU',    N'LE_EDU_PERIOD', N'GR_OT30',     N'OT_EDU',  0),
    (N'BAO_VE_24',  N'SHD_EDU',  N'Bảo vệ 24h',                  N'07:00 hôm nay – 07:00 hôm sau',      2,   N'LOG_GUARD',  N'LE_10',         N'GR_HALF',     N'OT_EDU',  0),
    (N'ACA_HC',     N'SHD_ACADEMY', N'Hành chính Học viện',      N'08:00–17:00',                        1,   N'LOG_STD',    N'LE_10',         N'GR_TH',       N'OT_ACADEMY', 0),
    (N'ACA_TOI',    N'SHD_ACADEMY', N'Lớp tối Học viện',         N'17:30–21:30',                        0.5, N'LOG_STD',    N'LE_10',         N'GR_TH',       NULL,       0);

DECLARE @Period TABLE ([Shift] NVARCHAR(50), [Seq] TINYINT, [S] INT, [E] INT, [Work] BIT, [Card] BIT, [Req] BIT, [Ot] TINYINT, [Auto] BIT);
INSERT @Period VALUES
    (N'HC', 1, 480, 720, 1,1,1,0,0), (N'HC', 2, 720, 810, 0,0,0,0,0), (N'HC', 3, 810, 1050, 1,1,1,0,0), (N'HC', 4, 1050, 1200, 1,0,0,1,0),
    (N'HC_SANG', 1, 480, 720, 1,1,1,0,0),
    (N'HC_CHIEU', 1, 810, 1050, 1,1,1,0,0),
    (N'HC_T7', 1, 480, 720, 1,1,1,0,0), (N'HC_T7', 2, 720, 900, 1,0,0,2,0),
    (N'CA1', 1, 360, 600, 1,1,1,0,0), (N'CA1', 2, 600, 630, 0,0,0,0,0), (N'CA1', 3, 630, 840, 1,1,1,0,0), (N'CA1', 4, 840, 960, 1,0,0,1,1),
    (N'CA2', 1, 840, 1080, 1,1,1,0,0), (N'CA2', 2, 1080, 1110, 0,0,0,0,0), (N'CA2', 3, 1110, 1320, 1,1,1,0,0), (N'CA2', 4, 1320, 1440, 1,0,0,4,0),
    (N'CA3', 1, 1320, 1560, 1,1,1,0,0), (N'CA3', 2, 1560, 1590, 0,0,0,0,0), (N'CA3', 3, 1590, 1800, 1,1,1,0,0),
    (N'LINH_HOAT', 1, 420, 1200, 1,1,0,0,0),
    (N'MIEN_CC', 1, 480, 1050, 1,1,0,0,0),
    (N'GV_CA_NGAY', 1, 450, 690, 1,1,1,0,0), (N'GV_CA_NGAY', 2, 690, 810, 0,0,0,0,0), (N'GV_CA_NGAY', 3, 810, 1020, 1,1,1,0,0), (N'GV_CA_NGAY', 4, 1080, 1260, 1,0,0,4,1),
    (N'GV_TOI', 1, 1080, 1260, 1,1,1,0,0),
    (N'GV_CUOI_TUAN', 1, 480, 690, 1,1,1,0,0), (N'GV_CUOI_TUAN', 2, 690, 840, 0,0,0,0,0), (N'GV_CUOI_TUAN', 3, 840, 1050, 1,1,1,0,0), (N'GV_CUOI_TUAN', 4, 1050, 1170, 1,0,0,2,0),
    (N'VP_EDU', 1, 510, 720, 1,1,1,0,0), (N'VP_EDU', 2, 720, 780, 0,0,0,0,0), (N'VP_EDU', 3, 780, 1050, 1,1,1,0,0), (N'VP_EDU', 4, 1050, 1170, 1,0,0,1,0),
    (N'BAO_VE_24', 1, 420, 720, 1,1,1,0,0), (N'BAO_VE_24', 2, 720, 780, 0,0,0,0,0), (N'BAO_VE_24', 3, 780, 1140, 1,1,1,0,0), (N'BAO_VE_24', 4, 1140, 1860, 1,1,0,0,0),
    (N'ACA_HC', 1, 480, 720, 1,1,1,0,0), (N'ACA_HC', 2, 720, 780, 0,0,0,0,0), (N'ACA_HC', 3, 780, 1020, 1,1,1,0,0), (N'ACA_HC', 4, 1020, 1140, 1,0,0,1,0),
    (N'ACA_TOI', 1, 1050, 1290, 1,1,1,0,0);

INSERT [dbo].[Ta_Shifts] ([Id],[LegalEntityId],[Code],[Name],[Description],[ShiftCardCount],[TheoryNonOtMinutes],[LogRuleId],[LateEarlyRuleId],[GeneralRuleId],[OtScaleSetId],[IsAttendanceExempt])
SELECT NEWID(), m.[Id], v.[Code], v.[Name], v.[Descr], v.[Card], 0,
       (SELECT [Id] FROM [dbo].[Ta_LogRules] WHERE [Code] = v.[Log]),
       (SELECT [Id] FROM [dbo].[Ta_LateEarlyRules] WHERE [Code] = v.[LateEarly]),
       (SELECT [Id] FROM [dbo].[Ta_GeneralRules] WHERE [Code] = v.[General]),
       (SELECT [Id] FROM [dbo].[Ta_OtScaleSets] WHERE [Code] = v.[Ot]),
       v.[Exempt]
FROM @Shift v JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_Shifts] x WHERE x.[Code] = v.[Code]);

-- Ca chưa có period (mới tạo) → thêm period; ca HC có sẵn từ lần nạp trước giữ nguyên.
INSERT [dbo].[Ta_ShiftPeriods] ([Id],[ShiftId],[Seq],[StartOffsetMinutes],[EndOffsetMinutes],[IsWorking],[UseForCardCount],[IsRequired],[OtIndex],[AutoApproveOt])
SELECT NEWID(), s.[Id], p.[Seq], p.[S], p.[E], p.[Work], p.[Card], p.[Req], p.[Ot], p.[Auto]
FROM @Period p JOIN [dbo].[Ta_Shifts] s ON s.[Code] = p.[Shift]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_ShiftPeriods] x WHERE x.[ShiftId] = s.[Id]);

-- Giờ công lý thuyết = tổng period làm việc không phải OT (giống TaShift.TheoryNonOtMinutes)
UPDATE s SET [TheoryNonOtMinutes] = ISNULL(t.[Minutes], 0)
FROM [dbo].[Ta_Shifts] s
OUTER APPLY (SELECT SUM(p.[EndOffsetMinutes] - p.[StartOffsetMinutes]) AS [Minutes]
             FROM [dbo].[Ta_ShiftPeriods] p WHERE p.[ShiftId] = s.[Id] AND p.[IsWorking] = 1 AND p.[OtIndex] = 0) t
WHERE s.[TheoryNonOtMinutes] <> ISNULL(t.[Minutes], 0);

-- ------------------------------------------------------------------ 6. Mẫu ngày
INSERT [dbo].[Ta_DailyPatterns] ([Id],[LegalEntityId],[Code],[Name],[ShiftId],[RequiredOneShift])
SELECT NEWID(), m.[Id], v.[Code], v.[Name], (SELECT [Id] FROM [dbo].[Ta_Shifts] WHERE [Code] = v.[Shift]), CASE WHEN v.[Shift] IS NULL THEN 0 ELSE 1 END
FROM (VALUES
    (N'',            N'D_HC',          N'Ngày hành chính',          N'HC'),
    (N'',            N'D_OFF',         N'Ngày nghỉ',                NULL),
    (N'',            N'D_HC_SANG',     N'Nửa ngày sáng',            N'HC_SANG'),
    (N'',            N'D_HC_CHIEU',    N'Nửa ngày chiều',           N'HC_CHIEU'),
    (N'',            N'D_HC_T7',       N'Sáng thứ 7',               N'HC_T7'),
    (N'',            N'D_CA1',         N'Ngày ca 1',                N'CA1'),
    (N'',            N'D_CA2',         N'Ngày ca 2',                N'CA2'),
    (N'',            N'D_CA3',         N'Ngày ca 3',                N'CA3'),
    (N'',            N'D_LINH_HOAT',   N'Ngày linh hoạt',           N'LINH_HOAT'),
    (N'',            N'D_MIEN_CC',     N'Ngày miễn chấm công',      N'MIEN_CC'),
    (N'SHD_EDU',     N'D_GV_CA_NGAY',  N'Giáo viên — ngày',         N'GV_CA_NGAY'),
    (N'SHD_EDU',     N'D_GV_TOI',      N'Giáo viên — tối',          N'GV_TOI'),
    (N'SHD_EDU',     N'D_GV_CUOI_TUAN',N'Giáo viên — cuối tuần',    N'GV_CUOI_TUAN'),
    (N'SHD_EDU',     N'D_VP_EDU',      N'Văn phòng giáo dục',       N'VP_EDU'),
    (N'SHD_EDU',     N'D_BAO_VE_24',   N'Trực bảo vệ 24h',          N'BAO_VE_24'),
    (N'SHD_EDU',     N'D_EDU_OFF',     N'Nghỉ (khối giáo dục)',     NULL),
    (N'SHD_ACADEMY', N'D_ACA_HC',      N'Học viện — hành chính',    N'ACA_HC'),
    (N'SHD_ACADEMY', N'D_ACA_TOI',     N'Học viện — lớp tối',       N'ACA_TOI')
) v([LeCode],[Code],[Name],[Shift])
JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_DailyPatterns] x WHERE x.[Code] = v.[Code]);

-- ------------------------------------------------------------------ 7. Mẫu tuần (T2..CN)
INSERT [dbo].[Ta_WeeklyPatterns] ([Id],[LegalEntityId],[Code],[Name],[MonPatternId],[TuePatternId],[WedPatternId],[ThuPatternId],[FriPatternId],[SatPatternId],[SunPatternId])
SELECT NEWID(), m.[Id], v.[Code], v.[Name],
       (SELECT [Id] FROM [dbo].[Ta_DailyPatterns] WHERE [Code] = v.[Mo]), (SELECT [Id] FROM [dbo].[Ta_DailyPatterns] WHERE [Code] = v.[Tu]),
       (SELECT [Id] FROM [dbo].[Ta_DailyPatterns] WHERE [Code] = v.[We]), (SELECT [Id] FROM [dbo].[Ta_DailyPatterns] WHERE [Code] = v.[Th]),
       (SELECT [Id] FROM [dbo].[Ta_DailyPatterns] WHERE [Code] = v.[Fr]), (SELECT [Id] FROM [dbo].[Ta_DailyPatterns] WHERE [Code] = v.[Sa]),
       (SELECT [Id] FROM [dbo].[Ta_DailyPatterns] WHERE [Code] = v.[Su])
FROM (VALUES
    (N'',            N'W_T2T6',         N'Thứ 2 – Thứ 6',                   N'D_HC', N'D_HC', N'D_HC', N'D_HC', N'D_HC', N'D_OFF', N'D_OFF'),
    (N'',            N'W_T2T7',         N'Thứ 2 – Thứ 7',                   N'D_HC', N'D_HC', N'D_HC', N'D_HC', N'D_HC', N'D_HC', N'D_OFF'),
    (N'',            N'W_SANG_T7',      N'T2–T6 + sáng thứ 7',              N'D_HC', N'D_HC', N'D_HC', N'D_HC', N'D_HC', N'D_HC_T7', N'D_OFF'),
    (N'',            N'W_CA1',          N'Ca 1 (T2–T7)',                    N'D_CA1', N'D_CA1', N'D_CA1', N'D_CA1', N'D_CA1', N'D_CA1', N'D_OFF'),
    (N'',            N'W_CA2',          N'Ca 2 (T2–T7)',                    N'D_CA2', N'D_CA2', N'D_CA2', N'D_CA2', N'D_CA2', N'D_CA2', N'D_OFF'),
    (N'',            N'W_CA3',          N'Ca 3 (CN–T6, nghỉ T7)',           N'D_CA3', N'D_CA3', N'D_CA3', N'D_CA3', N'D_CA3', N'D_OFF', N'D_CA3'),
    (N'',            N'W_LINH_HOAT',    N'Linh hoạt T2–T6',                 N'D_LINH_HOAT', N'D_LINH_HOAT', N'D_LINH_HOAT', N'D_LINH_HOAT', N'D_LINH_HOAT', N'D_OFF', N'D_OFF'),
    (N'',            N'W_MIEN_CC',      N'Miễn chấm công T2–T6',            N'D_MIEN_CC', N'D_MIEN_CC', N'D_MIEN_CC', N'D_MIEN_CC', N'D_MIEN_CC', N'D_OFF', N'D_OFF'),
    (N'',            N'W_PART_SANG',    N'Bán thời gian buổi sáng',         N'D_HC_SANG', N'D_HC_SANG', N'D_HC_SANG', N'D_HC_SANG', N'D_HC_SANG', N'D_OFF', N'D_OFF'),
    (N'SHD_EDU',     N'W_EDU_VP',       N'Văn phòng giáo dục T2–T6',        N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_EDU_OFF', N'D_EDU_OFF'),
    (N'SHD_EDU',     N'W_EDU_VP_T7',    N'Văn phòng giáo dục + sáng T7',    N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_HC_T7', N'D_EDU_OFF'),
    (N'SHD_EDU',     N'W_GV_NGAY',      N'Giáo viên ca ngày',               N'D_GV_CA_NGAY', N'D_GV_CA_NGAY', N'D_GV_CA_NGAY', N'D_GV_CA_NGAY', N'D_GV_CA_NGAY', N'D_HC_SANG', N'D_EDU_OFF'),
    (N'SHD_EDU',     N'W_GV_TOI',       N'Giáo viên ca tối T2–T6',          N'D_GV_TOI', N'D_GV_TOI', N'D_GV_TOI', N'D_GV_TOI', N'D_GV_TOI', N'D_EDU_OFF', N'D_EDU_OFF'),
    (N'SHD_EDU',     N'W_GV_CUOI_TUAN', N'Giáo viên cuối tuần (nghỉ T2–T3)', N'D_EDU_OFF', N'D_EDU_OFF', N'D_GV_TOI', N'D_GV_TOI', N'D_GV_TOI', N'D_GV_CUOI_TUAN', N'D_GV_CUOI_TUAN'),
    (N'SHD_EDU',     N'W_BAO_VE',       N'Bảo vệ trực cách ngày',           N'D_BAO_VE_24', N'D_EDU_OFF', N'D_BAO_VE_24', N'D_EDU_OFF', N'D_BAO_VE_24', N'D_EDU_OFF', N'D_BAO_VE_24'),
    (N'SHD_EDU',     N'W_SALES_EDU',    N'Tư vấn tuyển sinh (nghỉ T2)',     N'D_EDU_OFF', N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_VP_EDU', N'D_HC_SANG'),
    (N'SHD_ACADEMY', N'W_ACA_HC',       N'Học viện hành chính',             N'D_ACA_HC', N'D_ACA_HC', N'D_ACA_HC', N'D_ACA_HC', N'D_ACA_HC', N'D_OFF', N'D_OFF'),
    (N'SHD_ACADEMY', N'W_ACA_TOI',      N'Học viện lớp tối',                N'D_ACA_TOI', N'D_ACA_TOI', N'D_ACA_TOI', N'D_ACA_TOI', N'D_ACA_TOI', N'D_ACA_HC', N'D_OFF')
) v([LeCode],[Code],[Name],[Mo],[Tu],[We],[Th],[Fr],[Sa],[Su])
JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_WeeklyPatterns] x WHERE x.[Code] = v.[Code]);

-- ------------------------------------------------------------------ 8. Loại nghỉ
INSERT [dbo].[Ta_LeaveTypes] ([LegalEntityId],[Code],[Name],[PayType],[DeductBalance],[AllowDay],[AllowHalfDay],[AllowHour],[RequiresAttachment],[MaxDaysPerRequest],[OrderIndex])
SELECT m.[Id], v.[Code], v.[Name], v.[Pay], v.[Deduct], v.[D], v.[H], v.[Hr], v.[Att], v.[Max], v.[Ord]
FROM (VALUES
    (N'',        N'AL',      N'Nghỉ phép năm',                    N'Paid',            1, 1, 1, 1, 0, NULL, 10),
    (N'',        N'UL',      N'Nghỉ không lương',                 N'Unpaid',          0, 1, 1, 1, 0, 30,   20),
    (N'',        N'SI',      N'Nghỉ ốm hưởng BHXH',               N'SocialInsurance', 0, 1, 1, 0, 1, 30,   30),
    (N'',        N'SI_CHILD',N'Nghỉ chăm con ốm (BHXH)',          N'SocialInsurance', 0, 1, 1, 0, 1, 20,   31),
    (N'',        N'MAT',     N'Nghỉ thai sản',                    N'SocialInsurance', 0, 1, 0, 0, 1, 180,  32),
    (N'',        N'PRENATAL',N'Nghỉ khám thai',                   N'SocialInsurance', 0, 1, 1, 0, 1, 2,    33),
    (N'',        N'MARRY',   N'Nghỉ kết hôn',                     N'Paid',            0, 1, 0, 0, 1, 3,    40),
    (N'',        N'CHILD_MARRY', N'Nghỉ con kết hôn',             N'Paid',            0, 1, 0, 0, 1, 1,    41),
    (N'',        N'FUNERAL', N'Nghỉ tang',                        N'Paid',            0, 1, 0, 0, 0, 3,    42),
    (N'',        N'COMP',    N'Nghỉ bù',                          N'Paid',            0, 1, 1, 1, 0, NULL, 50),
    (N'',        N'STUDY',   N'Nghỉ đi học / đào tạo',            N'Paid',            0, 1, 1, 1, 1, 10,   60),
    (N'',        N'PERSONAL',N'Nghỉ việc riêng có giấy tờ',       N'Unpaid',          0, 0, 1, 1, 1, 1,    70),
    (N'SHD_EDU', N'EDU_TERM',N'Nghỉ giữa kỳ học (giáo viên)',     N'Paid',            0, 1, 0, 0, 0, 7,    80),
    (N'SHD_EDU', N'EDU_EXAM',N'Nghỉ coi thi bù',                  N'Paid',            0, 1, 1, 0, 0, 2,    81)
) v([LeCode],[Code],[Name],[Pay],[Deduct],[D],[H],[Hr],[Att],[Max],[Ord])
JOIN @LeMap m ON m.[LeCode] = v.[LeCode]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_LeaveTypes] x WHERE x.[Code] = v.[Code]);

-- ------------------------------------------------------------------ 9. Lịch nghiệp vụ mẫu + cài đặt pháp nhân
DECLARE @Cal UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Sys_BusinessCalendars] WHERE [Code] = N'TA_DEMO_VN');
IF @Cal IS NULL
BEGIN
    SET @Cal = NEWID();
    INSERT [dbo].[Sys_BusinessCalendars] ([Id],[Code],[Name],[TimeZoneId],[LegalEntityId],[IsDefault],[IsActive])
    VALUES (@Cal, N'TA_DEMO_VN', N'Lịch lễ VN 2026–2027 (mẫu TA)', N'SE Asia Standard Time', @EDU, 0, 1);
END;

INSERT [dbo].[Sys_BusinessCalendarHolidays] ([CalendarId],[Date],[Name],[IsWorkingDay])
SELECT @Cal, v.[D], v.[Name], v.[Work]
FROM (VALUES
    ('2026-01-01', N'Tết Dương lịch (mẫu)', 0),
    ('2026-02-14', N'Tết Nguyên đán (mẫu)', 0), ('2026-02-15', N'Tết Nguyên đán (mẫu)', 0), ('2026-02-16', N'Tết Nguyên đán (mẫu)', 0),
    ('2026-02-17', N'Tết Nguyên đán (mẫu)', 0), ('2026-02-18', N'Tết Nguyên đán (mẫu)', 0), ('2026-02-19', N'Tết Nguyên đán (mẫu)', 0),
    ('2026-02-20', N'Tết Nguyên đán (mẫu)', 0),
    ('2026-04-27', N'Giỗ Tổ Hùng Vương — nghỉ bù (mẫu)', 0),
    ('2026-04-30', N'Ngày Thống nhất (mẫu)', 0), ('2026-05-01', N'Quốc tế Lao động (mẫu)', 0),
    ('2026-08-29', N'Làm bù cho nghỉ Quốc khánh (mẫu)', 1),
    ('2026-08-31', N'Quốc khánh — nghỉ liền (mẫu)', 0), ('2026-09-01', N'Quốc khánh (mẫu)', 0), ('2026-09-02', N'Quốc khánh (mẫu)', 0),
    ('2026-11-20', N'Ngày Nhà giáo VN — nghỉ nội bộ (mẫu)', 0),
    ('2026-12-24', N'Làm nửa ngày Giáng sinh — vẫn đi làm (mẫu)', 1),
    ('2027-01-01', N'Tết Dương lịch (mẫu)', 0),
    ('2027-02-04', N'Tết Nguyên đán (mẫu)', 0), ('2027-02-05', N'Tết Nguyên đán (mẫu)', 0), ('2027-02-08', N'Tết Nguyên đán (mẫu)', 0),
    ('2027-02-09', N'Tết Nguyên đán (mẫu)', 0), ('2027-02-10', N'Tết Nguyên đán (mẫu)', 0),
    ('2027-04-16', N'Giỗ Tổ Hùng Vương (mẫu)', 0),
    ('2027-04-30', N'Ngày Thống nhất (mẫu)', 0), ('2027-05-03', N'Quốc tế Lao động — nghỉ bù (mẫu)', 0),
    ('2027-09-02', N'Quốc khánh (mẫu)', 0), ('2027-09-03', N'Quốc khánh (mẫu)', 0)
) v([D],[Name],[Work])
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Sys_BusinessCalendarHolidays] h WHERE h.[CalendarId] = @Cal AND h.[Date] = v.[D]);

INSERT [dbo].[Ta_LegalEntitySettings] ([Id],[LegalEntityId],[NightStartMinutes],[NightEndMinutes],[PeriodStartDay],[CompOffEnabled],[CompOffExpiryMonths],
                                      [ConfirmationDays],[OtLateRegistrationDays],[MobilePhotoRequired],[DefaultCalendarId])
SELECT NEWID(), v.[Le], v.[NS], v.[NE], v.[PS], v.[CO], v.[COM], v.[Conf], v.[OtLate], v.[Photo], v.[Cal]
FROM (VALUES
    (@CORP, 1320, 360, 1,  0, 0,  3, 0, 0, CAST(NULL AS UNIQUEIDENTIFIER)),
    (@EDU,  1320, 360, 26, 1, 6,  5, 2, 1, @Cal),
    (@ACA,  1290, 330, 21, 1, 3,  3, 1, 0, CAST(NULL AS UNIQUEIDENTIFIER))
) v([Le],[NS],[NE],[PS],[CO],[COM],[Conf],[OtLate],[Photo],[Cal])
WHERE v.[Le] IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[Ta_LegalEntitySettings] x WHERE x.[LegalEntityId] = v.[Le]);

-- ------------------------------------------------------------------ 10. Gán lịch theo tầng
DECLARE @Assign TABLE ([ScopeType] NVARCHAR(20), [ScopeId] UNIQUEIDENTIFIER, [Le] UNIQUEIDENTIFIER, [Weekly] NVARCHAR(50), [From] DATE, [To] DATE, [Note] NVARCHAR(500));

-- Toàn hệ thống + pháp nhân (lịch sử: SHD_EDU T2–T6 tới hết 06/2026, từ 07/2026 làm thêm sáng T7)
INSERT @Assign VALUES
    (N'Global', NULL, NULL, N'W_T2T6', '2026-01-01', NULL, N'Lịch mặc định toàn hệ thống'),
    (N'LegalEntity', @CORP, @CORP, N'W_T2T7', '2026-07-01', NULL, N'Tập đoàn làm thứ 7'),
    (N'LegalEntity', @EDU, @EDU, N'W_EDU_VP', '2026-01-01', '2026-06-30', N'Khối giáo dục — nửa đầu năm'),
    (N'LegalEntity', @EDU, @EDU, N'W_EDU_VP_T7', '2026-07-01', NULL, N'Khối giáo dục — từ 07/2026 làm sáng T7');
IF @ACA IS NOT NULL INSERT @Assign VALUES (N'LegalEntity', @ACA, @ACA, N'W_ACA_HC', '2026-01-01', NULL, N'Học viện hành chính');

-- Chi nhánh của SHD_EDU
INSERT @Assign
SELECT N'Branch', b.[Id], b.[LegalEntityId], N'W_EDU_VP', '2026-09-01', NULL, N'Chi nhánh không làm thứ 7'
FROM [dbo].[Org_Branches] b WHERE b.[LegalEntityId] = @EDU;

-- Đơn vị: theo mã đơn vị demo (đơn vị không tồn tại thì bỏ qua)
INSERT @Assign
SELECT N'OrgUnit', u.[Id], u.[LegalEntityId], v.[Weekly], v.[From], v.[To], v.[Note]
FROM (VALUES
    (N'DEPT-KOR',       N'W_GV_NGAY',      '2026-01-01', '2026-08-31', N'Giáo viên tiếng Hàn — học kỳ 1'),
    (N'DEPT-KOR',       N'W_GV_CUOI_TUAN', '2026-09-01', NULL,         N'Giáo viên tiếng Hàn — chuyển lớp cuối tuần'),
    (N'DEPT-HR',        N'W_T2T6',         '2026-01-01', NULL,         N'Nhân sự làm giờ hành chính, không T7'),
    (N'DEPT-FIN',       N'W_EDU_VP',       '2026-03-01', NULL,         N'Kế toán — giờ văn phòng'),
    (N'TEAM-SALES-HN1', N'W_SALES_EDU',    '2026-05-01', NULL,         N'Tư vấn tuyển sinh Hà Nội 1 — nghỉ T2'),
    (N'DEPT-MKT',       N'W_LINH_HOAT',    '2026-04-01', NULL,         N'Marketing — giờ linh hoạt'),
    (N'DEPT-SALES',     N'W_SANG_T7',      '2026-01-01', NULL,         N'Khối kinh doanh (kế thừa cho các team con)')
) v([Code],[Weekly],[From],[To],[Note])
JOIN [dbo].[Org_Units] u ON u.[Code] = v.[Code] AND u.[LegalEntityId] = @EDU;

-- Nhân viên: lấy nhân viên đang làm của SHD_EDU theo thứ tự mã, gán lịch riêng cho 12 người
;WITH emp AS (
    SELECT e.[Id], e.[LegalEntityId], ROW_NUMBER() OVER (ORDER BY e.[EmployeeCode]) AS [rn]
    FROM [dbo].[Hrm_Employees] e WHERE e.[LegalEntityId] = @EDU AND e.[IsDeleted] = 0 AND e.[Status] = N'Active'
)
INSERT @Assign
SELECT N'Employee', emp.[Id], emp.[LegalEntityId], v.[Weekly], v.[From], v.[To], v.[Note]
FROM (VALUES
    (2,  N'W_CA1',       '2026-10-01', NULL,         N'Trực lễ tân ca sáng'),
    (5,  N'W_CA2',       '2026-10-01', NULL,         N'Trực lễ tân ca chiều'),
    (8,  N'W_CA3',       '2026-11-01', NULL,         N'Trực đêm ký túc xá'),
    (11, N'W_BAO_VE',    '2026-06-01', NULL,         N'Bảo vệ cơ sở'),
    (14, N'W_MIEN_CC',   '2026-01-01', NULL,         N'Quản lý — miễn chấm công'),
    (17, N'W_PART_SANG', '2026-08-01', '2026-12-31', N'Bán thời gian (sau thai sản)'),
    (17, N'W_EDU_VP',    '2027-01-01', NULL,         N'Quay lại toàn thời gian'),
    (20, N'W_GV_TOI',    '2026-09-01', NULL,         N'Giáo viên chỉ dạy tối'),
    (23, N'W_T2T7',      '2026-11-15', NULL,         N'Hỗ trợ mùa tuyển sinh'),
    (26, N'W_CA1',       '2026-07-01', '2026-10-31', N'Luân chuyển ca sáng'),
    (26, N'W_CA2',       '2026-11-01', NULL,         N'Luân chuyển ca chiều'),
    (29, N'W_LINH_HOAT', '2026-12-01', NULL,         N'Làm việc linh hoạt theo đề nghị'),
    (32, N'W_GV_NGAY',   '2026-09-01', NULL,         N'Giáo viên kiêm nhiệm'),
    (35, N'W_SANG_T7',   '2026-12-01', NULL,         N'Chuyển sang làm sáng T7')
) v([rn],[Weekly],[From],[To],[Note])
JOIN emp ON emp.[rn] = v.[rn];

INSERT [dbo].[Ta_ScheduleAssignments] ([Id],[ScopeType],[ScopeId],[LegalEntityId],[WeeklyPatternId],[EffectiveFrom],[EffectiveTo],[Note])
SELECT NEWID(), a.[ScopeType], a.[ScopeId], a.[Le], w.[Id], a.[From], a.[To], a.[Note]
FROM @Assign a JOIN [dbo].[Ta_WeeklyPatterns] w ON w.[Code] = a.[Weekly]
WHERE NOT EXISTS (
    SELECT 1 FROM [dbo].[Ta_ScheduleAssignments] x
    WHERE x.[ScopeType] = a.[ScopeType] AND ISNULL(x.[ScopeId], '00000000-0000-0000-0000-000000000000') = ISNULL(a.[ScopeId], '00000000-0000-0000-0000-000000000000')
      AND x.[EffectiveFrom] <= ISNULL(a.[To], '9999-12-31') AND ISNULL(x.[EffectiveTo], '9999-12-31') >= a.[From]);

-- ------------------------------------------------------------------ 11. Đổi ca theo ngày (11/2026 – 01/2027)
DECLARE @Ov TABLE ([EmployeeId] UNIQUEIDENTIFIER, [Le] UNIQUEIDENTIFIER, [D] DATE, [Pattern] NVARCHAR(50), [Source] NVARCHAR(20), [Reason] NVARCHAR(500),
                   PRIMARY KEY ([EmployeeId], [D]));
DECLARE @Days TABLE ([D] DATE PRIMARY KEY, [Iso] INT);
;WITH n AS (SELECT TOP (92) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS [i] FROM sys.all_objects)
INSERT @Days SELECT DATEADD(DAY, n.[i], '2026-11-01'), DATEDIFF(DAY, '19000101', DATEADD(DAY, n.[i], '2026-11-01')) % 7 + 1 FROM n;

;WITH emp AS (
    SELECT e.[Id], e.[LegalEntityId], ROW_NUMBER() OVER (ORDER BY e.[EmployeeCode]) AS [rn]
    FROM [dbo].[Hrm_Employees] e WHERE e.[LegalEntityId] = @EDU AND e.[IsDeleted] = 0 AND e.[Status] = N'Active'
),
rules AS (
    -- Đi làm cuối tuần theo công tác (thứ 7, tháng 12)
    SELECT emp.[Id], emp.[LegalEntityId], d.[D], N'D_VP_EDU' AS [Pattern], N'MissionWeekend' AS [Source], N'Hội thảo tuyển sinh cuối tuần' AS [Reason], 1 AS [Prio]
    FROM emp JOIN @Days d ON d.[Iso] = 6 AND d.[D] BETWEEN '2026-12-01' AND '2026-12-31' WHERE emp.[rn] % 5 = 0
    UNION ALL -- Thứ 2 tháng 11 làm nửa chiều (họp giao ban buổi sáng ở cơ sở khác)
    SELECT emp.[Id], emp.[LegalEntityId], d.[D], N'D_HC_CHIEU', N'Manual', N'Sáng thứ 2 họp giao ban ngoài cơ sở', 2
    FROM emp JOIN @Days d ON d.[Iso] = 1 AND d.[D] BETWEEN '2026-11-01' AND '2026-11-30' WHERE emp.[rn] % 4 = 1
    UNION ALL -- Thứ 4 nửa cuối tháng 12 đổi sang ca 2 (lớp tăng cường)
    SELECT emp.[Id], emp.[LegalEntityId], d.[D], N'D_CA2', N'Manual', N'Lớp tăng cường cuối năm', 3
    FROM emp JOIN @Days d ON d.[Iso] = 3 AND d.[D] BETWEEN '2026-12-14' AND '2026-12-31' WHERE emp.[rn] % 3 = 0
    UNION ALL -- Thứ 6 tháng 1/2027 làm nửa ngày sáng (chuẩn bị Tết)
    SELECT emp.[Id], emp.[LegalEntityId], d.[D], N'D_HC_SANG', N'Import', N'Chuẩn bị Tết — làm nửa ngày thứ 6', 4
    FROM emp JOIN @Days d ON d.[Iso] = 5 AND d.[D] BETWEEN '2027-01-01' AND '2027-01-31' WHERE emp.[rn] % 2 = 0
    UNION ALL -- Nghỉ đột xuất ngày 23/12
    SELECT emp.[Id], emp.[LegalEntityId], CAST('2026-12-23' AS DATE), N'D_EDU_OFF', N'Manual', N'Nghỉ đột xuất (sự cố điện tòa nhà)', 5
    FROM emp WHERE emp.[rn] % 7 = 2
    UNION ALL -- Trực Chủ nhật cuối tháng 11
    SELECT emp.[Id], emp.[LegalEntityId], CAST('2026-11-29' AS DATE), N'D_HC_SANG', N'MissionWeekend', N'Trực ngày hội tư vấn du học', 6
    FROM emp WHERE emp.[rn] % 6 = 3
    UNION ALL -- Đi ca đêm thay người nghỉ
    SELECT emp.[Id], emp.[LegalEntityId], d.[D], N'D_CA3', N'Manual', N'Trực đêm thay ca', 7
    FROM emp JOIN @Days d ON d.[D] IN ('2026-12-10', '2026-12-18', '2027-01-07') WHERE emp.[rn] % 9 = 4
),
ranked AS (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.[Id], r.[D] ORDER BY r.[Prio]) AS [k] FROM rules r)
INSERT @Ov SELECT [Id], [LegalEntityId], [D], [Pattern], [Source], [Reason] FROM ranked WHERE [k] = 1;

INSERT [dbo].[Ta_DailyOverrides] ([Id],[EmployeeId],[LegalEntityId],[WorkDate],[DailyPatternId],[Source],[Reason])
SELECT NEWID(), o.[EmployeeId], o.[Le], o.[D], p.[Id], o.[Source], o.[Reason]
FROM @Ov o JOIN [dbo].[Ta_DailyPatterns] p ON p.[Code] = o.[Pattern]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_DailyOverrides] x WHERE x.[EmployeeId] = o.[EmployeeId] AND x.[WorkDate] = o.[D]);

COMMIT;

-- ------------------------------------------------------------------ Tổng kết
SELECT N'Ta_LogRules' AS [Bang], COUNT(*) AS [SoDong] FROM [dbo].[Ta_LogRules]
UNION ALL SELECT N'Ta_LateEarlyRules', COUNT(*) FROM [dbo].[Ta_LateEarlyRules]
UNION ALL SELECT N'Ta_GeneralRules', COUNT(*) FROM [dbo].[Ta_GeneralRules]
UNION ALL SELECT N'Ta_OtScaleSets', COUNT(*) FROM [dbo].[Ta_OtScaleSets]
UNION ALL SELECT N'Ta_OtScaleLines', COUNT(*) FROM [dbo].[Ta_OtScaleLines]
UNION ALL SELECT N'Ta_Shifts', COUNT(*) FROM [dbo].[Ta_Shifts]
UNION ALL SELECT N'Ta_ShiftPeriods', COUNT(*) FROM [dbo].[Ta_ShiftPeriods]
UNION ALL SELECT N'Ta_DailyPatterns', COUNT(*) FROM [dbo].[Ta_DailyPatterns]
UNION ALL SELECT N'Ta_WeeklyPatterns', COUNT(*) FROM [dbo].[Ta_WeeklyPatterns]
UNION ALL SELECT N'Ta_LeaveTypes', COUNT(*) FROM [dbo].[Ta_LeaveTypes]
UNION ALL SELECT N'Ta_LegalEntitySettings', COUNT(*) FROM [dbo].[Ta_LegalEntitySettings]
UNION ALL SELECT N'Ta_ScheduleAssignments', COUNT(*) FROM [dbo].[Ta_ScheduleAssignments]
UNION ALL SELECT N'Ta_DailyOverrides', COUNT(*) FROM [dbo].[Ta_DailyOverrides]
UNION ALL SELECT N'Holidays TA_DEMO_VN', COUNT(*) FROM [dbo].[Sys_BusinessCalendarHolidays] h JOIN [dbo].[Sys_BusinessCalendars] c ON c.[Id] = h.[CalendarId] WHERE c.[Code] = N'TA_DEMO_VN';
