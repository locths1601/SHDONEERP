using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.SystemForms.DTOs;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;
using ShdOneErp.Application.Modules.SystemForms.Services;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class SystemFormServiceTests : IDisposable
{
    private readonly ShdOneErpDbContext _context;
    private readonly Mock<ISystemFormReadService> _readServiceMock;
    private readonly Mock<ICurrentUser> _currentUserMock;
    private readonly SystemFormService _formService;
    private readonly SystemFormRuntimeService _runtimeService;
    private readonly SystemFormCollectionService _collectionService;

    public SystemFormServiceTests()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase(databaseName: $"ShdOneErp_SystemForms_{Guid.NewGuid()}")
            .Options;

        _context = new ShdOneErpDbContext(options);
        _readServiceMock = new Mock<ISystemFormReadService>();
        _currentUserMock = new Mock<ICurrentUser>();
        _currentUserMock.Setup(x => x.UserId).Returns(Guid.NewGuid());
        _currentUserMock.Setup(x => x.Username).Returns("test_admin");

        _formService = new SystemFormService(_context, _readServiceMock.Object, _currentUserMock.Object);
        _runtimeService = new SystemFormRuntimeService(_context);
        _collectionService = new SystemFormCollectionService(_context);
    }

    public void Dispose()
    {
        _context.Database.EnsureDeleted();
        _context.Dispose();
    }

    [Fact]
    public async Task CreateDefinitionAsync_ShouldSucceed_WhenValidRequest()
    {
        // Arrange
        var featureId = Guid.NewGuid();
        var request = new CreateFormDefinitionRequest
        {
            FeatureId = featureId,
            FormCode = "TEST_FORM",
            Name = "Biểu mẫu kiểm thử",
            TargetType = "TEST_TARGET"
        };

        // Act
        var result = await _formService.CreateDefinitionAsync(request);

        // Assert
        Assert.True(result.Success);
        Assert.NotEqual(Guid.Empty, result.Data);

        var saved = await _context.FormDefinitions.FirstOrDefaultAsync(x => x.FormCode == "TEST_FORM");
        Assert.NotNull(saved);
        Assert.Equal("Biểu mẫu kiểm thử", saved.Name);
    }

    [Fact]
    public async Task CreateDefinitionAsync_ShouldFail_WhenDuplicateFormCode()
    {
        // Arrange
        var request = new CreateFormDefinitionRequest
        {
            FeatureId = Guid.NewGuid(),
            FormCode = "DUP_FORM",
            Name = "Form 1",
            TargetType = "TARGET_1"
        };
        await _formService.CreateDefinitionAsync(request);

        // Act
        var dupResult = await _formService.CreateDefinitionAsync(request);

        // Assert
        Assert.False(dupResult.Success);
        Assert.Equal("DUPLICATE_FORM_CODE", dupResult.ErrorCode);
    }

    [Fact]
    public async Task UpdateDraftAsync_ShouldAddFieldsAndPlacements()
    {
        // Arrange
        var defResult = await _formService.CreateDefinitionAsync(new CreateFormDefinitionRequest
        {
            FeatureId = Guid.NewGuid(),
            FormCode = "DRAFT_TEST",
            Name = "Draft Test",
            TargetType = "DRAFT_TARGET"
        });

        var updateReq = new UpdateFormDraftRequest
        {
            Fields = new List<FormFieldDraftInput>
            {
                new()
                {
                    FieldCode = "custom_text",
                    SectionKey = "GENERAL",
                    Label = "Ghi chú thêm",
                    ControlType = "TEXT",
                    BindingMode = "DYNAMIC_VALUE",
                    Required = true,
                    Visible = true
                }
            },
            Placements = new List<FormFieldPlacementDraftInput>
            {
                new()
                {
                    FieldCode = "custom_text",
                    Surface = "DRAWER",
                    TabKey = "GENERAL",
                    SectionKey = "GENERAL",
                    ColumnOrder = 1
                },
                new()
                {
                    FieldCode = "custom_text",
                    Surface = "QUICK_ENTRY_GRID",
                    GridKey = "STUDENT_QUICK_ENTRY",
                    ColumnOrder = 10,
                    DefaultVisible = true,
                    GridEditable = true
                }
            }
        };

        // Act
        var result = await _formService.UpdateDraftAsync("DRAFT_TEST", updateReq);

        // Assert
        Assert.True(result.Success);
        var fieldsInDb = await _context.FormFields.ToListAsync();
        Assert.Single(fieldsInDb);
        Assert.Equal("custom_text", fieldsInDb[0].FieldCode);

        var placementsInDb = await _context.FormFieldPlacements.ToListAsync();
        Assert.Equal(2, placementsInDb.Count);
    }

    [Fact]
    public async Task PublishDraftAsync_ShouldFail_WhenSelectFieldLacksCatalog()
    {
        // Arrange
        await _formService.CreateDefinitionAsync(new CreateFormDefinitionRequest
        {
            FeatureId = Guid.NewGuid(),
            FormCode = "INVALID_PUBLISH",
            Name = "Invalid Publish Test",
            TargetType = "TARGET_P"
        });

        await _formService.UpdateDraftAsync("INVALID_PUBLISH", new UpdateFormDraftRequest
        {
            Fields = new List<FormFieldDraftInput>
            {
                new()
                {
                    FieldCode = "source_select",
                    SectionKey = "GENERAL",
                    Label = "Nguồn",
                    ControlType = "SELECT",
                    BindingMode = "DYNAMIC_VALUE",
                    CatalogId = null // Thiếu CatalogId
                }
            }
        });

        // Act
        var pubResult = await _formService.PublishDraftAsync("INVALID_PUBLISH");

        // Assert
        Assert.False(pubResult.Success);
        Assert.Equal("MISSING_CATALOG", pubResult.ErrorCode);
    }

    [Fact]
    public async Task PublishDraftAsync_ShouldSucceed_WhenValid()
    {
        // Arrange
        var catalogId = Guid.NewGuid();
        await _formService.CreateDefinitionAsync(new CreateFormDefinitionRequest
        {
            FeatureId = Guid.NewGuid(),
            FormCode = "VALID_PUBLISH",
            Name = "Valid Publish Test",
            TargetType = "TARGET_VP"
        });

        await _formService.UpdateDraftAsync("VALID_PUBLISH", new UpdateFormDraftRequest
        {
            Fields = new List<FormFieldDraftInput>
            {
                new()
                {
                    FieldCode = "source_select",
                    SectionKey = "GENERAL",
                    Label = "Nguồn",
                    ControlType = "SELECT",
                    BindingMode = "DYNAMIC_VALUE",
                    CatalogId = catalogId
                }
            },
            Placements = new List<FormFieldPlacementDraftInput>
            {
                new()
                {
                    FieldCode = "source_select",
                    Surface = "DRAWER",
                    TabKey = "GENERAL",
                    SectionKey = "GENERAL"
                }
            }
        });

        // Act
        var pubResult = await _formService.PublishDraftAsync("VALID_PUBLISH");

        // Assert
        Assert.True(pubResult.Success);

        var formDef = await _context.FormDefinitions
            .Include(x => x.Versions)
            .FirstAsync(x => x.FormCode == "VALID_PUBLISH");

        var published = formDef.Versions.FirstOrDefault(x => x.State == "PUBLISHED");
        Assert.NotNull(published);
        Assert.Equal(1, published.VersionNo);
    }

    [Fact]
    public async Task SaveCustomValuesAsync_ShouldPersistTypedValues()
    {
        // Arrange: Tạo form definition & publish
        var catalogId = Guid.NewGuid();
        var itemId = Guid.NewGuid();
        var catalog = new MasterDataCatalog("LEAD_SOURCE", "Nguồn");
        _context.MasterDataCatalogs.Add(catalog);
        var item = new MasterDataItem(catalog.Id, "FB", "Facebook");
        _context.MasterDataItems.Add(item);

        await _formService.CreateDefinitionAsync(new CreateFormDefinitionRequest
        {
            FeatureId = Guid.NewGuid(),
            FormCode = "RUNTIME_TEST",
            Name = "Runtime Test",
            TargetType = "STUDENT_PROFILE"
        });

        await _formService.UpdateDraftAsync("RUNTIME_TEST", new UpdateFormDraftRequest
        {
            Fields = new List<FormFieldDraftInput>
            {
                new() { FieldCode = "lead_source", SectionKey = "GENERAL", Label = "Nguồn", ControlType = "SELECT", CatalogId = catalog.Id },
                new() { FieldCode = "score", SectionKey = "GENERAL", Label = "Điểm", ControlType = "NUMBER" },
                new() { FieldCode = "verified", SectionKey = "GENERAL", Label = "Đã duyệt", ControlType = "BOOLEAN" }
            }
        });
        await _formService.PublishDraftAsync("RUNTIME_TEST");

        var studentPartyId = Guid.NewGuid();
        var values = new Dictionary<string, object?>
        {
            ["lead_source"] = item.Id.ToString(),
            ["score"] = 8.5m,
            ["verified"] = true
        };

        // Act
        var saveResult = await _runtimeService.SaveCustomValuesAsync("STUDENT_PROFILE", studentPartyId, values);

        // Assert
        Assert.True(saveResult.Success);

        var savedValues = await _context.FormFieldValues
            .Where(x => x.FormTargetType == "STUDENT_PROFILE" && x.RecordId == studentPartyId)
            .ToListAsync();

        Assert.Equal(3, savedValues.Count);
        var scoreVal = savedValues.First(x => x.FieldCode == "score");
        Assert.Equal(8.5m, scoreVal.DecimalValue);
        var verifiedVal = savedValues.First(x => x.FieldCode == "verified");
        Assert.True(verifiedVal.BoolValue);
        var leadVal = savedValues.First(x => x.FieldCode == "lead_source");
        Assert.Equal(item.Id, leadVal.SelectedItemId);
    }

    [Fact]
    public async Task SaveCustomCollectionRowsAsync_ShouldCreateAndUpdateRows()
    {
        // Arrange
        await _formService.CreateDefinitionAsync(new CreateFormDefinitionRequest
        {
            FeatureId = Guid.NewGuid(),
            FormCode = "COLLECTION_FORM",
            Name = "Collection Form",
            TargetType = "STUDENT_PROFILE"
        });

        await _formService.UpdateDraftAsync("COLLECTION_FORM", new UpdateFormDraftRequest
        {
            RepeatableGroups = new List<FormRepeatableGroupDraftInput>
            {
                new()
                {
                    GroupCode = "CLUB_HISTORY",
                    Label = "Lịch sử CLB",
                    BindingMode = "CUSTOM_COLLECTION",
                    DrawerTabKey = "GENERAL",
                    DrawerSectionKey = "CLUBS",
                    Columns = new List<FormRepeatableColumnDraftInput>
                    {
                        new() { ColumnCode = "club_name", Label = "Tên CLB", ColumnType = "TEXT" },
                        new() { ColumnCode = "joined_year", Label = "Năm tham gia", ColumnType = "NUMBER" }
                    }
                }
            }
        });
        await _formService.PublishDraftAsync("COLLECTION_FORM");

        var studentPartyId = Guid.NewGuid();
        var request = new SaveCustomCollectionRowsRequest
        {
            Rows = new List<CustomCollectionRowInput>
            {
                new()
                {
                    RowOrder = 1,
                    Values = new Dictionary<string, object?>
                    {
                        ["club_name"] = "CLB Tiếng Nhật SHD",
                        ["joined_year"] = 2024
                    }
                },
                new()
                {
                    RowOrder = 2,
                    Values = new Dictionary<string, object?>
                    {
                        ["club_name"] = "CLB Cầu lông",
                        ["joined_year"] = 2025
                    }
                }
            }
        };

        // Act
        var result = await _collectionService.SaveCustomCollectionRowsAsync("STUDENT_PROFILE", studentPartyId, "CLUB_HISTORY", request);

        // Assert
        Assert.True(result.Success);

        var rowsInDb = await _context.FormCollectionRows
            .Include(x => x.CellValues)
            .Where(x => x.FormTargetType == "STUDENT_PROFILE" && x.RecordId == studentPartyId)
            .ToListAsync();

        Assert.Equal(2, rowsInDb.Count);
        Assert.Contains(rowsInDb, r => r.CellValues.Any(c => c.ColumnCode == "club_name" && c.StringValue == "CLB Tiếng Nhật SHD"));
    }
}
