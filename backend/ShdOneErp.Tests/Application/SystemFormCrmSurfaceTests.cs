using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.SystemForms.DTOs;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;
using ShdOneErp.Application.Modules.SystemForms.Services;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// CRM Phase A — Sprint A0, CR-FORM-01: surface mới cho CRM, giới hạn thẻ kanban,
/// lưu giá trị theo mã biểu mẫu (nhiều biểu mẫu cùng TargetType) và chế độ không tự lưu.
/// </summary>
public class SystemFormCrmSurfaceTests : IDisposable
{
    private readonly string _dbName = $"ShdOneErp_FormCrm_{Guid.NewGuid()}";
    private readonly ShdOneErpDbContext _context;
    private readonly SystemFormService _formService;
    private readonly SystemFormRuntimeService _runtimeService;

    public SystemFormCrmSurfaceTests()
    {
        _context = NewContext();
        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(x => x.UserId).Returns(Guid.NewGuid());
        currentUser.Setup(x => x.Username).Returns("test_admin");
        _formService = new SystemFormService(_context, new Mock<ISystemFormReadService>().Object, currentUser.Object);
        _runtimeService = new SystemFormRuntimeService(_context);
    }

    private ShdOneErpDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(_dbName).Options);

    public void Dispose()
    {
        _context.Database.EnsureDeleted();
        _context.Dispose();
    }

    private async Task CreateFormAsync(string formCode, string targetType, IEnumerable<(string field, string surface)> placements, params string[] textFields)
    {
        await _formService.CreateDefinitionAsync(new CreateFormDefinitionRequest
        {
            FeatureId = Guid.NewGuid(),
            FormCode = formCode,
            Name = formCode,
            TargetType = targetType
        });

        await _formService.UpdateDraftAsync(formCode, new UpdateFormDraftRequest
        {
            Fields = textFields.Select(f => new FormFieldDraftInput
            {
                FieldCode = f,
                SectionKey = "GENERAL",
                Label = f,
                ControlType = "TEXT",
                BindingMode = "DYNAMIC_VALUE"
            }).ToList(),
            Placements = placements.Select(p => new FormFieldPlacementDraftInput
            {
                FieldCode = p.field,
                Surface = p.surface,
                SectionKey = "GENERAL"
            }).ToList()
        });
    }

    [Fact]
    public async Task Publish_WithCrmSurfaces_Succeeds()
    {
        await CreateFormAsync("CRM_OPP_DEFAULT", "CrmOpportunity",
            new[] { ("gpa_thpt", "RECORD_PAGE"), ("gpa_thpt", "KANBAN_CARD"), ("gpa_thpt", "STAGE_POPUP") },
            "gpa_thpt");

        var result = await _formService.PublishDraftAsync("CRM_OPP_DEFAULT");

        Assert.True(result.Success, result.Message);
    }

    [Fact]
    public async Task Publish_FiveKanbanCardFields_FailsWithPlacementLimit()
    {
        var fields = new[] { "f1", "f2", "f3", "f4", "f5" };
        await CreateFormAsync("CRM_OPP_TOO_MANY", "CrmOpportunity", fields.Select(f => (f, "KANBAN_CARD")), fields);

        var result = await _formService.PublishDraftAsync("CRM_OPP_TOO_MANY");

        Assert.False(result.Success);
        Assert.Equal("FORM_PLACEMENT_LIMIT", result.ErrorCode);
    }

    [Fact]
    public async Task Publish_UnknownSurface_FailsWithInvalidSurface()
    {
        await CreateFormAsync("CRM_OPP_BAD_SURFACE", "CrmOpportunity", new[] { ("f1", "SIDEBAR") }, "f1");

        var result = await _formService.PublishDraftAsync("CRM_OPP_BAD_SURFACE");

        Assert.False(result.Success);
        Assert.Equal("INVALID_SURFACE", result.ErrorCode);
    }

    [Fact]
    public async Task SaveByFormCode_TwoFormsSameTargetType_UsesRequestedFormSchema()
    {
        // Hai layout pipeline cùng TargetType; field "absent_days" chỉ có ở form Hàn Quốc
        await CreateFormAsync("CRM_OPP_DE_AUSB", "CrmOpportunity", new[] { ("german_level", "RECORD_PAGE") }, "german_level");
        await _formService.PublishDraftAsync("CRM_OPP_DE_AUSB");
        await CreateFormAsync("CRM_OPP_KR_D41", "CrmOpportunity", new[] { ("absent_days", "RECORD_PAGE") }, "absent_days");
        await _formService.PublishDraftAsync("CRM_OPP_KR_D41");

        var recordId = Guid.NewGuid();
        var result = await _runtimeService.SaveCustomValuesByFormCodeAsync("CRM_OPP_KR_D41", recordId,
            new Dictionary<string, object?> { ["absent_days"] = "3", ["german_level"] = "B1" });

        Assert.True(result.Success, result.Message);
        var saved = await _context.FormFieldValues.Where(v => v.RecordId == recordId).ToListAsync();
        var only = Assert.Single(saved);
        Assert.Equal("absent_days", only.FieldCode);
        Assert.Equal("CRMOPPORTUNITY", only.FormTargetType);
    }

    [Fact]
    public async Task SaveByFormCode_AutoSaveFalse_DoesNotPersistUntilCallerSaves()
    {
        await CreateFormAsync("CRM_OPP_UOW", "CrmOpportunity", new[] { ("note_x", "RECORD_PAGE") }, "note_x");
        await _formService.PublishDraftAsync("CRM_OPP_UOW");
        var recordId = Guid.NewGuid();

        var result = await _runtimeService.SaveCustomValuesByFormCodeAsync("CRM_OPP_UOW", recordId,
            new Dictionary<string, object?> { ["note_x"] = "abc" }, autoSave: false);

        Assert.True(result.Success, result.Message);
        using (var other = NewContext())
        {
            Assert.Equal(0, await other.FormFieldValues.CountAsync(v => v.RecordId == recordId));
        }

        await _context.SaveChangesAsync();
        using (var other = NewContext())
        {
            Assert.Equal(1, await other.FormFieldValues.CountAsync(v => v.RecordId == recordId));
        }
    }

    [Fact]
    public async Task SaveByFormCode_UnknownForm_Fails()
    {
        var result = await _runtimeService.SaveCustomValuesByFormCodeAsync("NOPE", Guid.NewGuid(),
            new Dictionary<string, object?> { ["x"] = "1" });

        Assert.Equal("FORM_NOT_FOUND", result.ErrorCode);
    }

    [Fact]
    public void Validate_FourKanbanFieldsWithDuplicates_IsAllowed()
    {
        var error = FormSurfaces.Validate(new[]
        {
            ("a", "KANBAN_CARD"), ("b", "KANBAN_CARD"), ("c", "KANBAN_CARD"), ("d", "KANBAN_CARD"), ("a", "kanban_card")
        });

        Assert.Null(error);
    }
}
