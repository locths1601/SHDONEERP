# Ca làm việc: Sao chép + Giả lập công — Thiết kế

> Ngày: 05/12/2026 · Trạng thái: **PO đã duyệt 06/12/2026 — làm ngay, trước các quyết định nghiệp vụ đang chờ** · Phạm vi: TA — Cấu hình chấm công, bộ tính công
> Phần 1 của chuỗi nâng cấp "Tạo ca → Bảng phân ca → Lịch làm việc (ca, phép, OT, công tác) → Bảng công".
> Các phần sau bàn riêng, sau khi phần này xong.

## 1. Mục đích

Người cấu hình ca (HR / quản trị chấm công) hiện chỉ biết một ca tính ra bao nhiêu công **sau khi** đã gán lịch, có log thật và chạy tính công. Họ cần thử trước: "nhân viên vào 08:12, ra 17:05 thì được mấy công, trễ bao nhiêu; nếu nghỉ nửa ngày phép năm / không lương / BHXH thì công phép bao nhiêu; làm thêm 18:00–20:00 thì OT mức nào, bao nhiêu giờ" — để chỉnh ca, quy tắc, hệ số OT cho đúng ý trước khi áp cho người thật.

Hai việc:
1. **Sao chép**: tạo ca mới từ một ca có sẵn (điền sẵn mọi thông tin kể cả khung giờ), để tạo biến thể nhanh.
2. **Giả lập**: nhập một ngày giả định cho một ca **đã lưu**, xem ngay mọi chỉ số công mà bảng công sẽ ra.

## 2. Mục tiêu / Không làm / Phản mục tiêu

**Mục tiêu**
- Nút "Sao chép" trên dòng ca: mở form thêm mới điền sẵn từ ca gốc, mã để trống, tên thêm "(bản sao)".
- Nút "Giả lập" trên dòng ca: ngăn kéo nhập ngày giả định → kết quả từ **chính bộ tính công** đang chạy bảng công.
- Đầu vào giả lập: pháp nhân, loại ngày, các lần chấm (vào / ra), nghỉ (loại nghỉ + đơn vị + giờ), công tác, OT đã duyệt, đơn trễ / sớm đã duyệt.
- Đầu ra: công (theo từng thành phần), giờ, trễ / sớm, OT theo từng mức hệ số + nghỉ bù, giờ đêm, công lễ, trạng thái và ghi chú tính.

**Không làm (đợt này)**
- Giả lập ca **đang soạn chưa lưu** (để sau — xem mục 5, cách đã bỏ).
- Giả lập nhiều ngày / cả kỳ; giả lập cho một nhân viên thật (dùng log, đơn thật của họ).
- Hồ sơ "miễn chấm công" theo nhân viên (chỉ có miễn chấm công theo ca, vì nằm trong ca).
- Lưu các kịch bản giả lập.
- Sao chép cho các danh mục khác (quy tắc, mẫu ngày / tuần…): form dùng chung nên rẻ, nhưng chỉ làm nếu không phát sinh — để builder quyết (mục 7).

**Phản mục tiêu (làm ra mà dính cái này là hỏng)**
- Kết quả giả lập **khác** kết quả bảng công với cùng đầu vào (người dùng dựa vào con số này để chỉnh ca).
- Giả lập ghi bất cứ thứ gì vào dữ liệu thật (log, đơn, dòng công, lượt tính, sổ nghỉ bù).
- Giả lập để lộ dữ liệu nhân viên (giả lập không đọc nhân viên nào).
- Tính công thật thay đổi kết quả sau khi tái cấu trúc bộ tính công.

## 3. Ràng buộc

- Rule 10: migration SQL viết tay, idempotent, `YYYYMMDD_NNNN_*.sql`, không sửa file cũ. Số kế tiếp ghi ở `docs/wiki/migration-ledger.md` (0177 vào 05/12/2026 — kiểm lại lúc viết). Thủ tục phase phát hành lại bằng `CREATE OR ALTER` trong migration mới (đúng quy ước ở đầu `20261205_0108_TaTimecardEngineSkeleton.sql`).
- Bộ tính công giữ nguyên ràng buộc ở 0108: chỉ đọc, không transaction, không NOLOCK, không SQL động, không CTE; phase set-based theo (EmployeeId, WorkDate).
- Rule 00/50: đọc qua `ISpExecutor`; controller không chứa logic; deny-by-default (policy rõ trên action).
- Rule 20/25: `SideDrawer` 70/100, form RHF + zod, `controlSize`, 6 trạng thái UI, 4 viewport, nội dung phụ tiết chế (mục 6).
- `check.ps1` xanh (backend + frontend) trên lane DB đã migrate đầy đủ.

## 4. Hiện trạng (05/12/2026, `feature/ta-core@ab23065`)

- Bộ tính công = `sp_Ta_Timecard_Calculate` (điều phối, chỉ định nghĩa ở 0108) gọi 16 phase `sp_Ta_Timecard_Calc_<Phase>` đọc / ghi bảng tạm do điều phối tạo. Trả RS1 (dòng ngày, cùng cột `TaTimecardDayValues`), RS2 (OT theo đơn), và 7 bộ debug khi `@IsDebug = 1`.
- **Phase lấy dữ liệu vào** đọc dữ liệu nhân viên thật: Context (`Hrm_*`, `fn_Ta_ResolveSchedule`, `Ta_DailyOverrides`, `Ta_EmployeeTimeProfiles`, `Ta_TimecardPeriods`), Allowance (`Ta_LateEarlyRequests`), Leave (`Ta_LeaveRequests*`), Mission (`Ta_MissionRequests*`), Logs (`Ta_AttendanceLogs`), OtIntervals (`Ta_OtRequests`).
  - Leave, Mission, OtIntervals đã có bước nguồn tách bạch (`SELECT … INTO #LvSrc / #MsSrc / #OtSrc`), phần sau chỉ đọc bảng tạm + cấu hình.
  - Context, Allowance, Logs trộn đọc nguồn với biến đổi trong cùng câu lệnh.
- **Phase tính** (Periods, Timeline, Night, PeriodCalc, LateEarly, OtBuckets, HolidayCard, CardCount, Rounding, Finalize) chỉ đọc bảng tạm + cấu hình (`Ta_ShiftPeriods`, `Ta_LegalEntitySettings`, `Ta_GeneralRules`).
- .NET: `TaTimecardEngine` (Infrastructure, `TaTimecardReadService.Sp.cs`) gọi SP qua `ISpExecutor.ExecuteStoredProcedureMultipleAsync`.
- Test bộ tính công: `backend/ShdOneErp.Tests/Integration/TaEngine/` — 186 `[TaEngineFact]` (152 golden case), fixture `TaGoldenFixture` seed trong transaction rồi rollback.
- Màn: tab "Ca làm việc" trong `/ta/setup` (`TaSetupPage` + `catalogs.tsx` + `TaCatalogDrawer`), cột thao tác có Sửa / Ngừng dùng (quyền `ta.setup.manage`).
- Chưa có giả lập / chạy thử nào của bộ tính công (tab Debug của bảng công chỉ đọc dòng đã lưu).

## 5. Các cách đã cân nhắc

1. **Tách nguồn dữ liệu của phase lấy vào — ĐÃ CHỌN (PO chọn 05/12/2026).** Mỗi phase lấy vào đọc từ một bảng tạm *nguồn*; khi tính công thật, nguồn lấy từ dữ liệu thật; khi giả lập, nguồn lấy từ đầu vào người dùng nhập. Mọi logic biến đổi và tính dùng chung một bản → giả lập khớp bảng công theo cấu trúc. Đổi lại: phát hành lại 6 phase + điều phối, phải chạy lại toàn bộ test bộ tính công.
2. Thủ tục giả lập tự điền thẳng `#LeaveInt / #OtInt / #LogPair…`. Nhanh, không đụng bộ tính công, nhưng chép lại logic cắt phép theo ca, ghép cặp log, chọn mức OT → hai bản lệch nhau theo thời gian, đúng phản mục tiêu số 1. Bỏ.
3. Tính lại ở C# / trình duyệt. Lệch còn nhiều hơn cách 2. Bỏ.
4. Ghi ca / log / đơn giả vào bảng thật trong transaction rồi rollback. Dữ liệu thật bị khoá trong lúc chạy, dễ để lại rác, đi vòng quy trình. Bỏ.
5. (Về phạm vi) Giả lập ca đang soạn chưa lưu: cần các phase tính đọc định nghĩa ca / khung giờ từ bảng tạm thay vì `Ta_Shifts / Ta_ShiftPeriods` — sửa thêm nhiều phase đã ổn định. PO chọn làm ca đã lưu trước; ca đang soạn làm sau (cấu trúc bảng nguồn ở đây không chặn việc đó).

## 6. Thiết kế

### 6.1 Bộ tính công: bảng nguồn

Điều phối tạo thêm các bảng tạm **nguồn** (cột đúng như dữ liệu thô mà phase cần, mọi bảng có `EmployeeId, WorkDate` khi áp dụng):

| Bảng nguồn | Thay cho phần đọc thật trong | Nội dung |
|---|---|---|
| `#EmpSrc` + `#DaySrc` | Context | nhân viên (mốc hợp đồng) và từng ngày đã resolve: pháp nhân / chi nhánh / đơn vị, kỳ công + trạng thái kỳ, nguồn lịch, mẫu ngày, `ShiftId`, loại ngày từ lịch + tên lễ, còn / chưa có hợp đồng, cờ miễn chấm công theo hồ sơ |
| `#LateEarlySrc` | Allowance | phút trễ / sớm của đơn trễ-sớm đã duyệt theo ngày |
| `#LeaveSrc` | Leave | các khoảng nghỉ đã duyệt (đơn, đơn vị, buổi, loại nghỉ, giờ bắt đầu / kết thúc) |
| `#MissionSrc` | Mission | các khoảng công tác đã duyệt |
| `#LogSrc` | Logs | log chấm thô (giờ, ngoài vùng, nguồn, Id) trong cửa sổ đọc hiện tại (−1…+3 ngày) |
| `#OtSrc` | OtIntervals | đơn OT đã duyệt (chế độ, giờ, số giờ trước / giữa / sau, hình thức bù, thời điểm tạo) |

- Mỗi phase lấy vào được tách thành: **thủ tục đọc nguồn** `sp_Ta_Timecard_Src_<Phase>` (chỉ đọc dữ liệu thật → bảng nguồn; chỉ điều phối tính công thật gọi) và **phase biến đổi** `sp_Ta_Timecard_Calc_<Phase>` (chỉ đọc bảng nguồn + bảng tạm + cấu hình). Cấu hình (`Ta_Shifts`, `Ta_LeaveTypes.PayType`, `Ta_LogRules`, `Ta_LateEarlyRules`, `Ta_OtScaleLines`, `Ta_LegalEntitySettings`) vẫn đọc trong phase biến đổi — đó chính là thứ được giả lập.
- Thứ tự giữ nguyên; thủ tục nguồn của phase N chạy ngay trước phase N (nguồn Leave cần `#Day` đã có).
- Phát hành lại `sp_Ta_Timecard_Calculate` (tạo thêm bảng nguồn, gọi thủ tục nguồn) và 6 phase lấy vào trong migration mới. Phase tính không đổi.
- **Điều kiện xong của phần này**: toàn bộ 186 test bộ tính công + test tính công ở mức service chạy xanh **không sửa kỳ vọng nào**.

### 6.2 Thủ tục giả lập

`sp_Ta_Timecard_Simulate` — điều phối thứ hai, cùng bảng tạm và cùng thứ tự phase, nhưng **tự điền bảng nguồn từ tham số** và không gọi thủ tục nguồn nào:

- Một nhân viên ảo (`NEWID()`), một ngày công danh nghĩa cố định (hằng số trong thủ tục, chọn một thứ Hai không phải lễ); loại ngày lấy từ tham số chứ không từ lịch.
- **Loại ngày** chỉ gồm các tổ hợp mà tính công thật tạo ra được với một ca (*quyết định của người thiết kế*, theo `fn_Ta_ResolveSchedule` 0101 và Context 0127 — "nghỉ tuần mà có ca" không tồn tại trong bộ tính thật):
  - `Required` — **ngày làm bắt buộc**: `RequiredOneShift = 1`, `DayType = Workday`, `OtDayType = Workday`;
  - `Optional` — **ngày nghỉ tuần có ca (không bắt buộc)**: `RequiredOneShift = 0`, `DayType = Workday`, `OtDayType = Weekend` — đúng ca OT ngày nghỉ của golden case `OTD_OtOnAnOptionalDay_UsesTheWeekendDayLevel_AndEarnsNoCard` (mẫu `D_HC_OPT`);
  - `Holiday` — **ngày lễ** (có tên lễ giả định), loại ngày như khi lịch có ngày lễ không làm việc.
  RS1 trả `DayType` đúng như bộ tính thật lưu.
- Tham số: `@CurrentUserId`, `@LegalEntityId`, `@ShiftId`, `@DayKind` (xem "Loại ngày" ngay dưới), và các danh sách đầu vào truyền bằng kiểu bảng (TVP) — mỗi giờ là **phút kể từ 00:00 của ngày công** (> 1440 = hôm sau), giống `startOffsetMinutes` của ca:
  - lần chấm: phút, cờ ngoài vùng;
  - nghỉ: loại nghỉ, đơn vị (ngày / nửa ngày / giờ), buổi, phút bắt đầu / kết thúc;
  - công tác: đơn vị, buổi, phút bắt đầu / kết thúc;
  - OT: chế độ (khoảng giờ / theo số giờ), phút bắt đầu / kết thúc hoặc số giờ trước / giữa / sau, hình thức bù (trả tiền / nghỉ bù);
  - đơn trễ / sớm: phút trễ, phút sớm.
- Mỗi dòng OT giả lập mang một `OtRequestId` giữ chỗ (`NEWID()`) để phần quy đổi nghỉ bù hoạt động như đơn thật.- Kiểm tra (fail closed, trả kết quả rỗng): người gọi có `ta.setup.view` trong phạm vi pháp nhân (`fn_Ta_CanSee`); ca tồn tại, chưa xoá, phạm vi chung hoặc đúng pháp nhân; loại nghỉ dùng được cho pháp nhân; giới hạn số dòng mỗi danh sách (gợi ý ≤ 10 lần chấm, ≤ 3 nghỉ, ≤ 3 OT, ≤ 2 công tác).
- Trả: RS1, RS2 như tính công thật + các bộ debug (dùng cho phần diễn giải). Không ghi bảng thật nào.
- Ca **ngừng dùng** vẫn giả lập được (để thử bản sao lưu ở trạng thái ngừng dùng).

### 6.3 Backend

- `POST /api/v1/ta/setup/shifts/{id}/simulate`, policy `Permission:ta.setup.view` (giả lập không đọc nhân viên nào; người xem cấu hình là người cần thử). POST vì thân yêu cầu là danh sách — không ghi gì.
- Application: `ITaShiftSimulationService` (kiểm tra đầu vào, ánh xạ DTO giờ "HH:mm" + cờ hôm sau ↔ phút, quy đổi nghỉ bù từ RS2); Infrastructure: gọi SP qua `ISpExecutor` theo mẫu `TaTimecardEngine`.
- Lỗi chuẩn `{ code, message, errors, traceId }`: `TA_SIMULATION_INVALID_INPUT` (400, kèm lỗi theo trường), 404 khi ca không thấy trong phạm vi, 403 theo policy.

### 6.4 Màn hình

- **Sao chép** (quyền `ta.setup.manage`): nút biểu tượng trên dòng ca, cạnh Sửa. Mở `TaCatalogDrawer` ở chế độ *thêm mới*, điền sẵn từ ca gốc (gồm khung giờ, quy tắc, bộ hệ số OT, phạm vi), mã trống, tên "<tên gốc> (bản sao)". Lưu là tạo ca mới bình thường.
- **Giả lập** (quyền `ta.setup.view`): nút biểu tượng trên dòng ca, mở `SideDrawer` "Giả lập ca <mã>":

```
Giả lập ca HC — Hành chính                      [Scale 70% | 100%]
 Pháp nhân [Công ty A ▾]   Loại ngày [Ngày làm bắt buộc ▾]
 Chấm công   Vào [08:12]  Ra [17:05]            + Thêm lần chấm
 Nghỉ        [Phép năm ▾] [Nửa ngày ▾] [Chiều ▾] + Thêm
 Công tác    —                                   + Thêm
 OT đã duyệt [Khoảng giờ ▾] [18:00]–[20:00] [Trả tiền ▾] + Thêm
 Đơn trễ/sớm Trễ [ ] phút  Sớm [ ] phút
                                                 [Tính lại]
 ─────────────────────────────────────────────────────────────
 Công ghi nhận 1,0   (làm việc 0,5 · phép có lương 0,5)
 Giờ làm 3h48 / chuẩn 8h · Trễ 12' · Sớm 0' · Giờ đêm 0
 Nghỉ: có lương 4h · không lương 0 · BHXH 0 · Công tác 0
 OT: 150% 2h · Nghỉ bù +0 · Công lễ 0
 Trạng thái: Hợp lệ        ▸ Diễn giải (khung giờ, đoạn thời gian)
```

  - Giờ nhập dạng `HH:mm` + nút "hôm sau" cho giờ qua đêm; mặc định điền sẵn một cặp vào / ra đúng giờ ca.
  - Kết quả cập nhật khi bấm "Tính lại" (và tự tính lần đầu khi mở). Chỉ số 0 làm mờ, không thêm câu (Rule 25 mục 6); giải thích từng chỉ số đặt vào tooltip.
  - **Nghỉ bù** hiển thị số phút **được cộng vào sổ nghỉ bù** (phút OT nghỉ bù × hệ số, làm tròn theo từng đơn — dùng lại `TaBalanceCompOffConversion`, hàm C# thuần), không phải phút OT thô (*quyết định của người thiết kế*: đó là con số người chỉnh hệ số OT cần thấy; khớp G9 "90 phút × 150% = +135").
  - "Diễn giải" (thu gọn mặc định): bảng khung giờ của ca và các đoạn thời gian mà bộ tính đã chia (từ bộ debug), để người dùng hiểu vì sao ra con số.
  - Đủ trạng thái: đang tính, lỗi (traceId + Thử lại), 403, đầu vào không hợp lệ (lỗi dưới ô).

### 6.5 Kiểm thử

- **Hồi quy bộ tính công**: 186 test `TaEngine` + test service tính công xanh, không sửa kỳ vọng.
- **Đối chiếu (quan trọng nhất)**: với một tập golden case đại diện (ngày làm bắt buộc đủ giờ, trễ / sớm, thiếu log, nghỉ ngày / nửa ngày / giờ theo 3 loại trả lương, công tác, OT khoảng giờ + theo giờ + nghỉ bù, ca đêm, ngày nghỉ tuần có ca (OT ngày nghỉ), ngày lễ, ca miễn chấm công), dựng nhân viên thật trong fixture rồi so RS1/RS2 của `Calculate` với `Simulate` cùng đầu vào — phải bằng nhau từng cột (trừ `EmployeeId`, ngày).
- Không ghi: đếm dòng các bảng `Ta_*` trước / sau giả lập.
- API: có / không quyền, ca của pháp nhân khác, đầu vào sai, giới hạn số dòng; mục cho phép trong `ControllerActionPolicyGuardTests` nếu guard yêu cầu.
- Frontend: Sao chép điền đúng, mã trống; ngăn kéo giả lập gửi đúng thân yêu cầu và hiện kết quả; 6 trạng thái; 4 viewport khi kiểm trên trình duyệt.

## 7. Để builder quyết

- Tên chính xác các thủ tục nguồn / bảng nguồn, chia migration (một hay vài file), tên DTO.
- Cách tách câu lệnh `#Day` của Context (đọc `fn_Ta_ResolveSchedule` vào `#DaySrc` rồi suy cờ từ đó) miễn kết quả không đổi; kiểm thời gian chạy tính công cả pháp nhân trước / sau không xấu đi rõ.
- Giới hạn số dòng đầu vào cụ thể.
- Có bật "Sao chép" cho các danh mục khác không (form dùng chung): chỉ làm nếu không cần xử lý riêng từng danh mục.
- Bố cục chi tiết phần "Diễn giải".

## 8. Việc sau khi xong

- Cập nhật `docs/hrm/TA_CORE_SPEC_V1.md` §2 / §4 (cấu trúc bảng nguồn + thủ tục giả lập) và ADR liên quan bộ tính công.
- Wiki: `docs/wiki/migration-ledger.md` (số migration), `ta-core-build.md` (dòng ghi nhận).
- Phần 2 của chuỗi (Bảng phân ca) bàn tiếp sau khi PO dùng thử giả lập.
