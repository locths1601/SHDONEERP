using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Hrm.Profile;

/// <summary>
/// HRM-EMP-001 E4 — trang hồ sơ, tab Lý lịch (mục 9.2): mỗi thẻ lưu riêng, ghi lịch sử từng ô (giá trị cũ, ai sửa, ngày nào),
/// sửa CCCD / họ tên / ngày sinh bắt buộc lý do, đổi CCCD mới thì giữ CCCD cũ ở trạng thái hết hiệu lực, sửa CCCD / SĐT / email
/// chạy kiểm tra trùng (mục 3.3). Thông tin công việc không sửa ở đây — đi qua "Ghi nhận thay đổi" (E2).
/// </summary>
public class HrmProfileService : IHrmProfileService
{
    public const string EmployeeViewPermission = "hrm.employee.view";
    public const string EmployeeEditPermission = "hrm.employee.edit";
    public const string PiiViewPermission = "hrm.employee.pii.view";
    public const string PiiEditPermission = "hrm.employee.pii.edit";

    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private static readonly Regex Digits = new(@"^\d{9}$|^\d{12}$", RegexOptions.Compiled);
    private static readonly Regex PhonePattern = new(@"^\+?[0-9 .\-()]{8,20}$", RegexOptions.Compiled);
    private static readonly Regex EmailPattern = new(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.Compiled);

    private static readonly IReadOnlyDictionary<string, string> AddressTypeLabels = new Dictionary<string, string>
    {
        ["PermanentResidence"] = "Thường trú",
        ["TemporaryResidence"] = "Tạm trú",
        ["CurrentContact"] = "Chỗ ở hiện tại",
        ["EmergencyContact"] = "Liên hệ khẩn cấp",
    };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IHrmProfileReadService _read;
    private readonly IPartyDuplicateService _duplicates;

    public HrmProfileService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IHrmProfileReadService read, IPartyDuplicateService duplicates)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _duplicates = duplicates;
    }

    private Guid? UserId => _currentUser.UserId;

    // =====================================================================================
    // Đọc
    // =====================================================================================

    public async Task<Result<EmployeeProfileDto>> GetProfileAsync(Guid employeeId, CancellationToken ct = default)
    {
        var raw = await _read.GetProfileAsync(employeeId, ct);
        var h = raw.Header;
        if (h == null) return Result<EmployeeProfileDto>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        if (!await CanAtAsync(EmployeeViewPermission, h.LegalEntityId, ct))
            return Result<EmployeeProfileDto>.Fail("FORBIDDEN", "Bạn không có quyền xem hồ sơ nhân sự của pháp nhân này.");

        var canViewPii = await CanAtAsync(PiiViewPermission, h.LegalEntityId, ct);
        var dto = new EmployeeProfileDto
        {
            EmployeeId = h.EmployeeId,
            EmployeeCode = h.EmployeeCode,
            LegalEntityId = h.LegalEntityId,
            PartyId = h.PartyId,
            RowVersionBase64 = Convert.ToBase64String(h.RowVersion),
            FirstName = h.FirstName,
            LastName = h.LastName,
            FullName = h.FullName,
            DateOfBirth = h.DateOfBirth,
            Gender = h.Gender,
            Nationality = h.Nationality,
            ReligionItemId = h.ReligionItemId,
            ReligionName = h.ReligionName,
            MaritalStatusItemId = h.MaritalStatusItemId,
            MaritalStatusName = h.MaritalStatusName,
            CitizenId = canViewPii ? h.CitizenId : Mask(h.CitizenId),
            CitizenIdIssueDate = canViewPii ? h.CitizenIdIssueDate : null,
            CitizenIdIssuingAuthority = canViewPii ? h.CitizenIdIssuingAuthority : null,
            FormerCitizenIds = canViewPii
                ? raw.Identifications.Where(i => !i.IsActive).Select(i => new FormerCitizenIdDto
                {
                    Number = i.Number, IssueDate = i.IssueDate, IssuingAuthority = i.IssuingAuthority, RecordedAtUtc = i.CreatedAtUtc,
                }).ToList()
                : new List<FormerCitizenIdDto>(),
            PhoneNumber = h.PhoneNumber,
            Email = h.Email,
            Addresses = raw.Addresses.Select(a => { a.AddressTypeLabel = AddressTypeLabel(a.AddressType); return a; }).ToList(),
            Dependents = raw.Dependents.Select(d =>
            {
                d.RelationshipLabel = FamilyRelationships.Label(d.Relationship);
                if (!canViewPii) d.CitizenId = Mask(d.CitizenId);
                return d;
            }).ToList(),
            Educations = raw.Educations.Select(x => { x.LevelLabel = EducationLevels.Label(x.Level); return x; }).ToList(),
            IsSalesman = h.IsSalesman,
            MaxActiveLeads = h.MaxActiveLeads,
            IsAutoLeadAssigned = h.IsAutoLeadAssigned,
            Notes = h.Notes,
            History = raw.HistoryMarkers.ToList(),
            CanEdit = await CanAtAsync(EmployeeEditPermission, h.LegalEntityId, ct),
            CanViewPii = canViewPii,
            CanEditPii = await CanAtAsync(PiiEditPermission, h.LegalEntityId, ct),
        };
        return Result<EmployeeProfileDto>.Ok(dto);
    }

    public async Task<Result<IReadOnlyList<FieldChangeDto>>> GetFieldHistoryAsync(Guid employeeId, string? fieldKey, CancellationToken ct = default)
    {
        var le = await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId).Select(e => (Guid?)e.LegalEntityId).FirstOrDefaultAsync(ct);
        if (le == null) return Result<IReadOnlyList<FieldChangeDto>>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        if (!await CanAtAsync(EmployeeViewPermission, le.Value, ct))
            return Result<IReadOnlyList<FieldChangeDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem hồ sơ nhân sự của pháp nhân này.");
        var canViewPii = await CanAtAsync(PiiViewPermission, le.Value, ct);

        var rows = await _read.GetFieldHistoryAsync(employeeId, fieldKey, ct);
        IReadOnlyList<FieldChangeDto> list = rows.Select(r => new FieldChangeDto
        {
            Id = r.Id,
            FieldKey = r.FieldKey,
            FieldLabel = r.FieldLabel,
            OldValue = r.IsSensitive && !canViewPii ? Mask(r.OldValue) : r.OldValue,
            NewValue = r.IsSensitive && !canViewPii ? Mask(r.NewValue) : r.NewValue,
            ReasonLabel = string.IsNullOrEmpty(r.ReasonCode) ? null : ProfileChangeReasons.Label(r.ReasonCode),
            ReasonNote = r.ReasonNote,
            ChangedByName = r.ChangedByName ?? "Hệ thống",
            ChangedAtUtc = r.CreatedAtUtc,
        }).ToList();
        return Result<IReadOnlyList<FieldChangeDto>>.Ok(list);
    }

    // =====================================================================================
    // Thẻ "Thông tin cá nhân"
    // =====================================================================================

    public async Task<Result> UpdatePersonalAsync(Guid employeeId, UpdatePersonalInfoRequest r, CancellationToken ct = default)
    {
        var (employee, party, error) = await LoadForEditAsync(employeeId, r.RowVersionBase64, ct);
        if (error != null) return error;
        var person = party!.Person!;

        if (string.IsNullOrWhiteSpace(r.LastName) || string.IsNullOrWhiteSpace(r.FirstName))
            return Result.Fail("NAME_REQUIRED", "Nhập đủ họ đệm và tên.");
        if (r.DateOfBirth.HasValue && (r.DateOfBirth.Value.Date > DateTime.UtcNow.Date.AddYears(-15) || r.DateOfBirth.Value.Year < 1930))
            return Result.Fail("DOB_INVALID", "Ngày sinh không hợp lệ (người lao động phải từ đủ 15 tuổi).");

        var currentId = ActiveCitizenId(party);
        var idTouched = r.CitizenId != null || r.CitizenIdIssueDate.HasValue || r.CitizenIdIssuingAuthority != null;
        var newIdNumber = r.CitizenId?.Trim();
        var idNumberChanged = r.CitizenId != null && !string.Equals(newIdNumber, currentId?.IdentificationNumber, StringComparison.OrdinalIgnoreCase);
        var idInfoChanged = idTouched && (idNumberChanged
            || r.CitizenIdIssueDate?.Date != currentId?.IssueDate?.Date
            || NullIfEmpty(r.CitizenIdIssuingAuthority) != NullIfEmpty(currentId?.IssuingAuthority));

        if (idInfoChanged && !await CanAtAsync(PiiEditPermission, employee!.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN_PII", "Bạn không có quyền sửa CCCD.");
        if (idNumberChanged && string.IsNullOrWhiteSpace(newIdNumber))
            return Result.Fail("CITIZEN_ID_REQUIRED", "Không thể xóa số CCCD. Nếu số cũ sai, hãy nhập số đúng.");
        if (idNumberChanged && !Digits.IsMatch(newIdNumber!))
            return Result.Fail("CITIZEN_ID_INVALID", "Số CCCD gồm 12 chữ số (CMND cũ 9 chữ số).");
        if (r.CitizenIdIssueDate.HasValue && r.CitizenIdIssueDate.Value.Date > DateTime.UtcNow.Date)
            return Result.Fail("CITIZEN_ID_ISSUE_DATE_INVALID", "Ngày cấp CCCD không được sau hôm nay.");

        var nameChanged = !string.Equals(person.LastName.Trim(), r.LastName.Trim(), StringComparison.Ordinal)
                          || !string.Equals(person.FirstName.Trim(), r.FirstName.Trim(), StringComparison.Ordinal);
        var dobChanged = person.DateOfBirth?.Date != r.DateOfBirth?.Date;
        // Điền lần đầu (ô đang trống) không phải "sửa" — không bắt lý do
        var needsReason = nameChanged || (dobChanged && person.DateOfBirth.HasValue)
                          || (idNumberChanged && !string.IsNullOrWhiteSpace(currentId?.IdentificationNumber));
        var reason = r.ReasonCode?.Trim().ToUpperInvariant();
        if (needsReason)
        {
            if (string.IsNullOrEmpty(reason) || !ProfileChangeReasons.All.Contains(reason))
                return Result.Fail("REASON_REQUIRED", "Sửa họ tên, ngày sinh hoặc CCCD cần chọn lý do: Nhập sai / Đổi CCCD mới / Khác.");
            if (reason == ProfileChangeReasons.NewId && !idNumberChanged)
                return Result.Fail("REASON_NEW_ID_NEEDS_ID", "Lý do \"Đổi CCCD mới\" chỉ dùng khi nhập số CCCD mới.");
            if (reason == ProfileChangeReasons.Other && string.IsNullOrWhiteSpace(r.ReasonNote))
                return Result.Fail("REASON_NOTE_REQUIRED", "Lý do \"Khác\" cần ghi rõ.");
        }
        else
        {
            reason = null;
        }

        // Kiểm tra trùng khi đổi CCCD / họ tên / ngày sinh (ngữ cảnh HRM_EDIT, bỏ qua chính người này)
        List<PendingDuplicateDecision> decisions = new();
        if (nameChanged || dobChanged || idNumberChanged)
        {
            var check = await _duplicates.EnforceAsync(DuplicateContexts.HrmEdit, employee!.LegalEntityId, new DuplicateCheckInput
            {
                IdNumber = idNumberChanged ? newIdNumber : null,
                FullName = $"{r.LastName.Trim()} {r.FirstName.Trim()}",
                DateOfBirth = r.DateOfBirth?.Date,
            }, r.DuplicateResolution, new[] { party.Id }, ct);
            if (!check.Success) return Result.Fail(check.ErrorCode!, check.Message!);
            decisions.AddRange(check.Data!);
        }

        var religionRes = await ResolveMasterItemNameAsync("PERSON_RELIGION", "Tôn giáo", r.ReligionItemId, ct);
        if (!religionRes.Success) return Result.Fail(religionRes.ErrorCode!, religionRes.Message!);
        var maritalRes = await ResolveMasterItemNameAsync("STUDENT_MARITAL_STATUS", "Tình trạng hôn nhân", r.MaritalStatusItemId, ct);
        if (!maritalRes.Success) return Result.Fail(maritalRes.ErrorCode!, maritalRes.Message!);

        var oldReligionName = person.ReligionItemId.HasValue
            ? await _context.MasterDataItems.AsNoTracking().Where(i => i.Id == person.ReligionItemId.Value).Select(i => i.Name).FirstOrDefaultAsync(ct)
            : null;
        var oldMaritalName = person.MaritalStatusItemId.HasValue
            ? await _context.MasterDataItems.AsNoTracking().Where(i => i.Id == person.MaritalStatusItemId.Value).Select(i => i.Name).FirstOrDefaultAsync(ct)
            : null;

        var changes = new ChangeLog(employee!.Id, reason, r.ReasonNote, UserId, _currentUser.Username);
        changes.Add("personal.lastName", "Họ đệm", person.LastName, r.LastName.Trim());
        changes.Add("personal.firstName", "Tên", person.FirstName, r.FirstName.Trim());
        changes.Add("personal.dateOfBirth", "Ngày sinh", FormatDate(person.DateOfBirth), FormatDate(r.DateOfBirth));
        changes.Add("personal.gender", "Giới tính", GenderLabel(person.Gender), GenderLabel(r.Gender));
        changes.Add("personal.nationality", "Quốc tịch", person.Nationality, NullIfEmpty(r.Nationality));
        if (person.ReligionItemId != r.ReligionItemId)
            changes.Add("personal.religion", "Tôn giáo", oldReligionName, religionRes.Data);
        if (person.MaritalStatusItemId != r.MaritalStatusItemId)
            changes.Add("personal.maritalStatus", "Tình trạng hôn nhân", oldMaritalName, maritalRes.Data);

        try
        {
            person.Update(
                r.FirstName.Trim(),
                r.LastName.Trim(),
                r.DateOfBirth?.Date,
                NullIfEmpty(r.Gender),
                NullIfEmpty(r.Nationality),
                r.ReligionItemId,
                r.MaritalStatusItemId);
            if (idInfoChanged)
            {
                var number = idNumberChanged ? newIdNumber! : currentId?.IdentificationNumber;
                if (string.IsNullOrWhiteSpace(number))
                    return Result.Fail("CITIZEN_ID_REQUIRED", "Nhập số CCCD trước khi nhập ngày cấp / nơi cấp.");
                changes.Add("personal.citizenId", "Số CCCD", currentId?.IdentificationNumber, number, sensitive: true);
                changes.Add("personal.citizenIdIssueDate", "Ngày cấp CCCD", FormatDate(currentId?.IssueDate), FormatDate(r.CitizenIdIssueDate), sensitive: true);
                changes.Add("personal.citizenIdIssuingAuthority", "Nơi cấp CCCD", currentId?.IssuingAuthority, NullIfEmpty(r.CitizenIdIssuingAuthority), sensitive: true);
                // "Nhập sai" sửa đè; "Đổi CCCD mới" / "Khác" giữ số cũ ở trạng thái hết hiệu lực
                if (!idNumberChanged || reason == ProfileChangeReasons.Typo)
                    party.CorrectIdentification("CitizenId", number, r.CitizenIdIssueDate, r.CitizenIdIssuingAuthority);
                else
                    party.ReplaceIdentification("CitizenId", number, r.CitizenIdIssueDate, r.CitizenIdIssuingAuthority);
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }

        if (!changes.Any) return Result.Ok("Không có thay đổi.");
        await _duplicates.StageDecisionsAsync(DuplicateContexts.HrmEdit, decisions, party.Id, r.DuplicateResolution?.Reason, ct);
        await SaveAsync(employee, changes, ct);
        return Result.Ok("Đã lưu thông tin cá nhân.");
    }

    private async Task<Result<string?>> ResolveMasterItemNameAsync(string catalogCode, string label, Guid? itemId, CancellationToken ct)
    {
        if (!itemId.HasValue) return Result<string?>.Ok(null);
        if (itemId.Value == Guid.Empty)
            return Result<string?>.Fail("INVALID_MASTER_DATA_ITEM", $"{label} không hợp lệ.");

        var item = await (
            from i in _context.MasterDataItems.AsNoTracking()
            join c in _context.MasterDataCatalogs.AsNoTracking() on i.CatalogId equals c.Id
            where i.Id == itemId.Value
            select new { i.Name, i.IsActive, CatalogCode = c.Code, CatalogActive = c.IsActive }
        ).FirstOrDefaultAsync(ct);

        if (item == null || !item.IsActive || !item.CatalogActive || !string.Equals(item.CatalogCode, catalogCode, StringComparison.OrdinalIgnoreCase))
            return Result<string?>.Fail("INVALID_MASTER_DATA_ITEM", $"{label} không tồn tại hoặc đã ngừng sử dụng trong Master Data.");

        return Result<string?>.Ok(item.Name);
    }

    // =====================================================================================
    // Thẻ "Liên hệ"
    // =====================================================================================

    public async Task<Result> UpdateContactAsync(Guid employeeId, UpdateContactInfoRequest r, CancellationToken ct = default)
    {
        var (employee, party, error) = await LoadForEditAsync(employeeId, r.RowVersionBase64, ct);
        if (error != null) return error;

        var phone = NullIfEmpty(r.PhoneNumber);
        var email = NullIfEmpty(r.Email)?.ToLowerInvariant();
        if (phone == null) return Result.Fail("PHONE_REQUIRED", "Nhập số điện thoại liên lạc.");
        if (!PhonePattern.IsMatch(phone)) return Result.Fail("PHONE_INVALID", "Số điện thoại không hợp lệ.");
        if (email != null && !EmailPattern.IsMatch(email)) return Result.Fail("EMAIL_INVALID", "Email không hợp lệ.");

        var oldPhone = PrimaryContact(party!, ContactType.Phone);
        var oldEmail = PrimaryContact(party!, ContactType.Email);
        var phoneChanged = !string.Equals(oldPhone, phone, StringComparison.OrdinalIgnoreCase);
        var emailChanged = !string.Equals(oldEmail, email, StringComparison.OrdinalIgnoreCase);
        if (!phoneChanged && !emailChanged) return Result.Ok("Không có thay đổi.");

        var check = await _duplicates.EnforceAsync(DuplicateContexts.HrmEdit, employee!.LegalEntityId, new DuplicateCheckInput
        {
            Phone = phoneChanged ? phone : null,
            Email = emailChanged ? email : null,
        }, r.DuplicateResolution, new[] { party!.Id }, ct);
        if (!check.Success) return Result.Fail(check.ErrorCode!, check.Message!);

        var changes = new ChangeLog(employee.Id, null, null, UserId, _currentUser.Username);
        changes.Add("contact.phone", "Số điện thoại", oldPhone, phone);
        changes.Add("contact.email", "Email", oldEmail, email);
        try
        {
            if (phoneChanged) party.SetPrimaryContact(ContactType.Phone, phone);
            if (emailChanged)
            {
                if (email == null) party.ClearPrimaryContact(ContactType.Email);
                else party.SetPrimaryContact(ContactType.Email, email);
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }

        await _duplicates.StageDecisionsAsync(DuplicateContexts.HrmEdit, check.Data!, party.Id, r.DuplicateResolution?.Reason, ct);
        await SaveAsync(employee, changes, ct);
        return Result.Ok("Đã lưu thông tin liên hệ.");
    }

    // =====================================================================================
    // Thẻ "Địa chỉ" (thường trú, tạm trú, chỗ ở hiện tại, liên hệ khẩn cấp)
    // =====================================================================================

    public async Task<Result<Guid>> SaveAddressAsync(Guid employeeId, Guid? addressId, SaveAddressRequest r, CancellationToken ct = default)
    {
        var (employee, _, error) = await LoadForEditAsync(employeeId, r.RowVersionBase64, ct, loadParty: false);
        if (error != null) return Result<Guid>.Fail(error.ErrorCode!, error.Message!);

        var type = r.AddressType?.Trim() ?? string.Empty;
        if (!AddressTypeLabels.ContainsKey(type)) return Result<Guid>.Fail("ADDRESS_TYPE_INVALID", "Chọn loại địa chỉ.");
        var isEmergency = type == "EmergencyContact";
        if (isEmergency && (string.IsNullOrWhiteSpace(r.ContactPersonName) || string.IsNullOrWhiteSpace(r.ContactPhoneNumber)))
            return Result<Guid>.Fail("EMERGENCY_CONTACT_REQUIRED", "Liên hệ khẩn cấp cần họ tên và số điện thoại.");
        if (isEmergency && !PhonePattern.IsMatch(r.ContactPhoneNumber!.Trim()))
            return Result<Guid>.Fail("PHONE_INVALID", "Số điện thoại người liên hệ không hợp lệ.");
        var line = NullIfEmpty(r.AddressLine) ?? (isEmergency ? "—" : null);
        if (line == null) return Result<Guid>.Fail("ADDRESS_LINE_REQUIRED", "Nhập địa chỉ.");

        var changes = new ChangeLog(employee!.Id, null, null, UserId, _currentUser.Username);
        EmployeeAddress address;
        try
        {
            if (addressId.HasValue)
            {
                address = (await _context.EmployeeAddresses.FirstOrDefaultAsync(a => a.Id == addressId.Value && a.EmployeeId == employeeId, ct))!;
                if (address == null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy địa chỉ.");
                if (address.AddressType != type) return Result<Guid>.Fail("ADDRESS_TYPE_LOCKED", "Không đổi được loại địa chỉ. Hãy xóa và thêm mới.");
                var before = AddressText(address.AddressType, address.AddressLine, address.ContactPersonName, address.ContactPhoneNumber, address.Relationship);
                address.Update(r.ProvinceUnitId, r.WardUnitId, line, r.ContactPersonName, r.ContactPhoneNumber, r.Relationship, r.IsPrimary);
                changes.Add($"address.{type}", AddressTypeLabel(type), before,
                    AddressText(type, line, r.ContactPersonName, r.ContactPhoneNumber, r.Relationship));
            }
            else
            {
                address = new EmployeeAddress(employeeId, type, r.ProvinceUnitId, r.WardUnitId, line, r.ContactPersonName, r.ContactPhoneNumber, r.Relationship, r.IsPrimary);
                await _context.EmployeeAddresses.AddAsync(address, ct);
                changes.Add($"address.{type}", AddressTypeLabel(type), null,
                    AddressText(type, line, r.ContactPersonName, r.ContactPhoneNumber, r.Relationship));
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }

        // Mỗi loại chỉ một địa chỉ chính
        if (r.IsPrimary)
        {
            var others = await _context.EmployeeAddresses
                .Where(a => a.EmployeeId == employeeId && a.AddressType == type && a.Id != address.Id && a.IsPrimary).ToListAsync(ct);
            foreach (var o in others)
                o.Update(o.ProvinceUnitId, o.WardUnitId, o.AddressLine, o.ContactPersonName, o.ContactPhoneNumber, o.Relationship, false);
        }

        await SaveAsync(employee, changes, ct);
        return Result<Guid>.Ok(address.Id, "Đã lưu địa chỉ.");
    }

    public async Task<Result> DeleteAddressAsync(Guid employeeId, Guid addressId, string? rowVersionBase64, CancellationToken ct = default)
    {
        var (employee, _, error) = await LoadForEditAsync(employeeId, rowVersionBase64, ct, loadParty: false);
        if (error != null) return error;
        var address = await _context.EmployeeAddresses.FirstOrDefaultAsync(a => a.Id == addressId && a.EmployeeId == employeeId, ct);
        if (address == null) return Result.Fail("NOT_FOUND", "Không tìm thấy địa chỉ.");

        var changes = new ChangeLog(employee!.Id, null, null, UserId, _currentUser.Username);
        changes.Add($"address.{address.AddressType}", AddressTypeLabel(address.AddressType),
            AddressText(address.AddressType, address.AddressLine, address.ContactPersonName, address.ContactPhoneNumber, address.Relationship), "(đã xóa)");
        _context.EmployeeAddresses.Remove(address);
        await SaveAsync(employee, changes, ct);
        return Result.Ok("Đã xóa địa chỉ.");
    }

    // =====================================================================================
    // Thẻ "Gia đình & người phụ thuộc"
    // =====================================================================================

    public async Task<Result<Guid>> SaveDependentAsync(Guid employeeId, Guid? dependentId, SaveDependentRequest r, CancellationToken ct = default)
    {
        var (employee, _, error) = await LoadForEditAsync(employeeId, r.RowVersionBase64, ct, loadParty: false);
        if (error != null) return Result<Guid>.Fail(error.ErrorCode!, error.Message!);

        if (r.CitizenId != null)
        {
            if (!await CanAtAsync(PiiEditPermission, employee!.LegalEntityId, ct))
                return Result<Guid>.Fail("FORBIDDEN_PII", "Bạn không có quyền nhập CCCD người thân.");
            if (!string.IsNullOrWhiteSpace(r.CitizenId) && !Digits.IsMatch(r.CitizenId.Trim()))
                return Result<Guid>.Fail("CITIZEN_ID_INVALID", "Số CCCD gồm 12 chữ số (CMND cũ 9 chữ số).");
        }
        if (!string.IsNullOrWhiteSpace(r.PhoneNumber) && !PhonePattern.IsMatch(r.PhoneNumber.Trim()))
            return Result<Guid>.Fail("PHONE_INVALID", "Số điện thoại không hợp lệ.");

        var changes = new ChangeLog(employee!.Id, null, null, UserId, _currentUser.Username);
        EmployeeDependent dependent;
        try
        {
            if (dependentId.HasValue)
            {
                dependent = (await _context.EmployeeDependents.FirstOrDefaultAsync(d => d.Id == dependentId.Value && d.EmployeeId == employeeId, ct))!;
                if (dependent == null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy người thân.");
                var before = DependentText(dependent);
                dependent.Update(r.FullName, r.Relationship, r.DateOfBirth, r.CitizenId ?? dependent.CitizenId, r.PhoneNumber,
                    r.IsTaxDependent, r.TaxDependentFrom, r.TaxDependentTo, r.Notes);
                changes.Add($"dependent.{dependent.Id}", "Gia đình & người phụ thuộc", before, DependentText(dependent), sensitive: true);
            }
            else
            {
                dependent = new EmployeeDependent(employeeId, r.FullName, r.Relationship, r.DateOfBirth, r.CitizenId, r.PhoneNumber,
                    r.IsTaxDependent, r.TaxDependentFrom, r.TaxDependentTo, r.Notes);
                await _context.EmployeeDependents.AddAsync(dependent, ct);
                changes.Add($"dependent.{dependent.Id}", "Gia đình & người phụ thuộc", null, DependentText(dependent), sensitive: true);
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }

        await SaveAsync(employee, changes, ct);
        return Result<Guid>.Ok(dependent.Id, "Đã lưu người thân.");
    }

    public async Task<Result> DeleteDependentAsync(Guid employeeId, Guid dependentId, string? rowVersionBase64, CancellationToken ct = default)
    {
        var (employee, _, error) = await LoadForEditAsync(employeeId, rowVersionBase64, ct, loadParty: false);
        if (error != null) return error;
        var dependent = await _context.EmployeeDependents.FirstOrDefaultAsync(d => d.Id == dependentId && d.EmployeeId == employeeId, ct);
        if (dependent == null) return Result.Fail("NOT_FOUND", "Không tìm thấy người thân.");
        var changes = new ChangeLog(employee!.Id, null, null, UserId, _currentUser.Username);
        changes.Add($"dependent.{dependent.Id}", "Gia đình & người phụ thuộc", DependentText(dependent), "(đã xóa)", sensitive: true);
        _context.EmployeeDependents.Remove(dependent);
        await SaveAsync(employee, changes, ct);
        return Result.Ok("Đã xóa người thân.");
    }

    // =====================================================================================
    // Thẻ "Trình độ"
    // =====================================================================================

    public async Task<Result<Guid>> SaveEducationAsync(Guid employeeId, Guid? educationId, SaveEducationRequest r, CancellationToken ct = default)
    {
        var (employee, _, error) = await LoadForEditAsync(employeeId, r.RowVersionBase64, ct, loadParty: false);
        if (error != null) return Result<Guid>.Fail(error.ErrorCode!, error.Message!);

        var changes = new ChangeLog(employee!.Id, null, null, UserId, _currentUser.Username);
        EmployeeEducation education;
        try
        {
            if (educationId.HasValue)
            {
                education = (await _context.EmployeeEducations.FirstOrDefaultAsync(x => x.Id == educationId.Value && x.EmployeeId == employeeId, ct))!;
                if (education == null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy trình độ.");
                var before = EducationText(education);
                education.Update(r.Level, r.Title, r.Major, r.School, r.GraduationYear, r.Classification, r.IsHighest, r.Notes);
                changes.Add($"education.{education.Id}", "Trình độ", before, EducationText(education));
            }
            else
            {
                var isFirst = !await _context.EmployeeEducations.AnyAsync(x => x.EmployeeId == employeeId, ct);
                education = new EmployeeEducation(employeeId, r.Level, r.Title, r.Major, r.School, r.GraduationYear, r.Classification, r.IsHighest || isFirst, r.Notes);
                await _context.EmployeeEducations.AddAsync(education, ct);
                changes.Add($"education.{education.Id}", "Trình độ", null, EducationText(education));
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }

        if (education.IsHighest)
        {
            var others = await _context.EmployeeEducations.Where(x => x.EmployeeId == employeeId && x.Id != education.Id && x.IsHighest).ToListAsync(ct);
            foreach (var o in others) o.SetHighest(false);
        }

        await SaveAsync(employee, changes, ct);
        return Result<Guid>.Ok(education.Id, "Đã lưu trình độ.");
    }

    public async Task<Result> DeleteEducationAsync(Guid employeeId, Guid educationId, string? rowVersionBase64, CancellationToken ct = default)
    {
        var (employee, _, error) = await LoadForEditAsync(employeeId, rowVersionBase64, ct, loadParty: false);
        if (error != null) return error;
        var education = await _context.EmployeeEducations.FirstOrDefaultAsync(x => x.Id == educationId && x.EmployeeId == employeeId, ct);
        if (education == null) return Result.Fail("NOT_FOUND", "Không tìm thấy trình độ.");
        var changes = new ChangeLog(employee!.Id, null, null, UserId, _currentUser.Username);
        changes.Add($"education.{education.Id}", "Trình độ", EducationText(education), "(đã xóa)");
        _context.EmployeeEducations.Remove(education);
        await SaveAsync(employee, changes, ct);
        return Result.Ok("Đã xóa trình độ.");
    }

    // =====================================================================================
    // Thẻ "Nhận lead / tuyển sinh" + ghi chú
    // =====================================================================================

    public async Task<Result> UpdateSalesSettingsAsync(Guid employeeId, UpdateSalesSettingsRequest r, CancellationToken ct = default)
    {
        var (employee, party, error) = await LoadForEditAsync(employeeId, r.RowVersionBase64, ct);
        if (error != null) return error;

        var changes = new ChangeLog(employee!.Id, null, null, UserId, _currentUser.Username);
        changes.Add("sales.isSalesman", "Nhận lead tuyển sinh", YesNo(employee.IsSalesman), YesNo(r.IsSalesman));
        changes.Add("sales.maxActiveLeads", "Số lead đang xử lý tối đa", employee.MaxActiveLeads.ToString(Vi), r.MaxActiveLeads.ToString(Vi));
        changes.Add("sales.isAutoLeadAssigned", "Tự động chia lead", YesNo(employee.IsAutoLeadAssigned), YesNo(r.IsSalesman && r.IsAutoLeadAssigned));
        changes.Add("notes", "Ghi chú", employee.Notes, NullIfEmpty(r.Notes));
        if (!changes.Any) return Result.Ok("Không có thay đổi.");
        try
        {
            employee.SetSalesSettings(r.IsSalesman, r.MaxActiveLeads, r.IsAutoLeadAssigned);
            employee.SetNotes(r.Notes);
            if (r.IsSalesman) party!.AddRole("Salesperson", employee.LegalEntityId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        await SaveAsync(employee, changes, ct);
        return Result.Ok("Đã lưu.");
    }

    // =====================================================================================
    // Bản nháp tiếp nhận (UX-08) — chỉ người tạo thấy
    // =====================================================================================

    public async Task<IReadOnlyList<OnboardingDraftSummaryDto>> ListDraftsAsync(CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Array.Empty<OnboardingDraftSummaryDto>();
        return await _context.OnboardingDrafts.AsNoTracking()
            .Where(d => d.OwnerUserId == UserId.Value)
            .OrderByDescending(d => d.UpdatedAtUtc ?? d.CreatedAtUtc)
            .Select(d => new OnboardingDraftSummaryDto
            {
                Id = d.Id, DisplayName = d.DisplayName, LegalEntityId = d.LegalEntityId, UpdatedAtUtc = d.UpdatedAtUtc ?? d.CreatedAtUtc,
            })
            .Take(20)
            .ToListAsync(ct);
    }

    public async Task<Result<OnboardingDraftDto>> GetDraftAsync(Guid draftId, CancellationToken ct = default)
    {
        var d = await _context.OnboardingDrafts.AsNoTracking().FirstOrDefaultAsync(x => x.Id == draftId && x.OwnerUserId == UserId, ct);
        if (d == null) return Result<OnboardingDraftDto>.Fail("NOT_FOUND", "Không tìm thấy bản nháp.");
        return Result<OnboardingDraftDto>.Ok(new OnboardingDraftDto
        {
            Id = d.Id, DisplayName = d.DisplayName, LegalEntityId = d.LegalEntityId, UpdatedAtUtc = d.UpdatedAtUtc ?? d.CreatedAtUtc, PayloadJson = d.PayloadJson,
        });
    }

    public async Task<Result<Guid>> SaveDraftAsync(Guid? draftId, SaveOnboardingDraftRequest r, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<Guid>.Fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn.");
        try
        {
            if (draftId.HasValue)
            {
                var d = await _context.OnboardingDrafts.FirstOrDefaultAsync(x => x.Id == draftId.Value && x.OwnerUserId == UserId.Value, ct);
                if (d == null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bản nháp.");
                d.Update(r.LegalEntityId, r.DisplayName, r.PayloadJson);
                await _context.SaveChangesAsync(ct);
                return Result<Guid>.Ok(d.Id, "Đã lưu nháp.");
            }
            var count = await _context.OnboardingDrafts.CountAsync(x => x.OwnerUserId == UserId.Value, ct);
            if (count >= 20) return Result<Guid>.Fail("DRAFT_LIMIT", "Bạn đã có 20 bản nháp. Hãy xóa bớt bản nháp cũ.");
            var draft = new OnboardingDraft(UserId.Value, r.LegalEntityId, r.DisplayName, r.PayloadJson);
            await _context.OnboardingDrafts.AddAsync(draft, ct);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(draft.Id, "Đã lưu nháp.");
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result> DeleteDraftAsync(Guid draftId, CancellationToken ct = default)
    {
        var d = await _context.OnboardingDrafts.FirstOrDefaultAsync(x => x.Id == draftId && x.OwnerUserId == UserId, ct);
        if (d == null) return Result.Ok("Bản nháp đã được xóa.");
        _context.OnboardingDrafts.Remove(d);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã xóa bản nháp.");
    }

    // =====================================================================================
    // Hỗ trợ
    // =====================================================================================

    private async Task<(Employee? Employee, Party? Party, Result? Error)> LoadForEditAsync(Guid employeeId, string? rowVersionBase64, CancellationToken ct, bool loadParty = true)
    {
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee == null) return (null, null, Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự."));
        if (!await CanAtAsync(EmployeeEditPermission, employee.LegalEntityId, ct))
            return (null, null, Result.Fail("FORBIDDEN", "Bạn không có quyền sửa hồ sơ nhân sự của pháp nhân này."));
        var concurrency = CheckRowVersion(employee.RowVersion, rowVersionBase64);
        if (concurrency != null) return (null, null, concurrency);
        if (!loadParty) return (employee, null, null);

        var party = await _context.Parties
            .Include(p => p.Person)
            .Include(p => p.Roles)
            .Include(p => p.ContactMethods)
            .Include(p => p.Identifications)
            .FirstOrDefaultAsync(p => p.Id == employee.PartyId, ct);
        if (party?.Person == null) return (null, null, Result.Fail("NOT_FOUND", "Không tìm thấy thông tin cá nhân của nhân sự."));
        return (employee, party, null);
    }

    private async Task SaveAsync(Employee employee, ChangeLog changes, CancellationToken ct)
    {
        employee.Touch();
        foreach (var c in changes.Items) await _context.EmployeeFieldChanges.AddAsync(c, ct);
        await _context.SaveChangesAsync(ct);
    }

    private async Task<bool> CanAtAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => UserId.HasValue && await _permissions.HasPermissionAsync(UserId.Value, permission, legalEntityId, cancellationToken: ct);

    private static Result? CheckRowVersion(byte[] current, string? rowVersionBase64)
    {
        if (string.IsNullOrWhiteSpace(rowVersionBase64)) return null;
        try
        {
            return current.SequenceEqual(Convert.FromBase64String(rowVersionBase64))
                ? null
                : Result.Fail("CONCURRENCY_CONFLICT", "Hồ sơ vừa được người khác cập nhật. Tải lại để xem thay đổi mới nhất rồi sửa lại.");
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại.");
        }
    }

    private static PartyIdentification? ActiveCitizenId(Party party) =>
        party.Identifications.Where(i => i.IsActive && i.IdentificationType.Equals("CitizenId", StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(i => i.CreatedAtUtc).FirstOrDefault();

    private static string? PrimaryContact(Party party, ContactType type) =>
        party.ContactMethods.Where(c => c.ContactType == type && c.IsPrimary).OrderByDescending(c => c.CreatedAtUtc).Select(c => c.Value).FirstOrDefault();

    internal static string? Mask(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        var v = value.Trim();
        return v.Length <= 3 ? new string('•', v.Length) : new string('•', v.Length - 3) + v[^3..];
    }

    private static string? NullIfEmpty(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim();
    private static string? FormatDate(DateTime? d) => d?.ToString("dd/MM/yyyy", Vi);
    private static string YesNo(bool v) => v ? "Có" : "Không";
    private static string AddressTypeLabel(string type) => AddressTypeLabels.TryGetValue(type, out var l) ? l : type;

    private static string? GenderLabel(string? g) => g switch
    {
        "Male" => "Nam",
        "Female" => "Nữ",
        "Other" => "Khác",
        null or "" => null,
        _ => g,
    };

    private static string AddressText(string type, string line, string? person, string? phone, string? relationship) =>
        type == "EmergencyContact"
            ? string.Join(" · ", new[] { person?.Trim(), relationship?.Trim(), phone?.Trim(), line == "—" ? null : line }.Where(x => !string.IsNullOrWhiteSpace(x)))
            : line.Trim();

    private static string DependentText(EmployeeDependent d)
    {
        var parts = new List<string> { d.Summary() };
        if (d.DateOfBirth.HasValue) parts.Add($"sinh {FormatDate(d.DateOfBirth)}");
        if (!string.IsNullOrEmpty(d.CitizenId)) parts.Add($"CCCD {d.CitizenId}");
        if (!string.IsNullOrEmpty(d.PhoneNumber)) parts.Add($"SĐT {d.PhoneNumber}");
        if (d.IsTaxDependent && (d.TaxDependentFrom.HasValue || d.TaxDependentTo.HasValue))
            parts.Add($"giảm trừ {FormatDate(d.TaxDependentFrom) ?? "…"} – {FormatDate(d.TaxDependentTo) ?? "nay"}");
        if (!string.IsNullOrEmpty(d.Notes)) parts.Add(d.Notes);
        return string.Join(" · ", parts);
    }

    private static string EducationText(EmployeeEducation x)
    {
        var parts = new List<string> { x.Summary() };
        if (!string.IsNullOrEmpty(x.Classification)) parts.Add($"loại {x.Classification}");
        if (x.IsHighest) parts.Add("cao nhất");
        if (!string.IsNullOrEmpty(x.Notes)) parts.Add(x.Notes);
        return string.Join(" · ", parts);
    }

    /// <summary>Gom các ô đổi trong một lần lưu thẻ; chỉ ghi ô có giá trị khác.</summary>
    private sealed class ChangeLog
    {
        private readonly Guid _employeeId;
        private readonly string? _reasonCode;
        private readonly string? _reasonNote;
        private readonly Guid? _userId;
        private readonly string? _userName;
        public List<EmployeeFieldChange> Items { get; } = new();
        public bool Any => Items.Count > 0;

        public ChangeLog(Guid employeeId, string? reasonCode, string? reasonNote, Guid? userId, string? userName)
        {
            _employeeId = employeeId;
            _reasonCode = reasonCode;
            _reasonNote = string.IsNullOrWhiteSpace(reasonNote) ? null : reasonNote.Trim();
            _userId = userId;
            _userName = userName;
        }

        public void Add(string key, string label, string? oldValue, string? newValue, bool sensitive = false)
        {
            var o = string.IsNullOrWhiteSpace(oldValue) ? null : oldValue.Trim();
            var n = string.IsNullOrWhiteSpace(newValue) ? null : newValue.Trim();
            if (string.Equals(o, n, StringComparison.Ordinal)) return;
            Items.Add(new EmployeeFieldChange(_employeeId, key, label, o, n, sensitive, _reasonCode, _reasonNote, _userId, _userName));
        }
    }
}
