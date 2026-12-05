using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Infrastructure.Authentication;
using Xunit;

namespace ShdOneErp.Tests.Domain;

public class DirectGbacTests
{
    [Fact]
    public async Task HasPermission_WithGlobalScope_ShouldGrantAccessToAnyLegalEntity()
    {
        // Arrange
        var mockSpExecutor = new Mock<ISpExecutor>();
        var userId = Guid.NewGuid();
        var anyLegalEntityId = Guid.NewGuid();

        var grants = new List<EffectivePermissionDto>
        {
            new() { PermissionCode = "org.legal_entity.view", ScopeType = "Global" }
        };

        mockSpExecutor.Setup(x => x.ExecuteStoredProcedureListAsync<EffectivePermissionDto>(
            "sp_Identity_User_GetEffectivePermissions",
            It.IsAny<object>(),
            It.IsAny<CancellationToken>()))
            .ReturnsAsync(grants);

        var resolver = new PermissionResolver(mockSpExecutor.Object);

        // Act
        var hasAccess = await resolver.HasPermissionAsync(userId, "org.legal_entity.view", anyLegalEntityId);

        // Assert
        hasAccess.Should().BeTrue();
    }

    [Fact]
    public async Task HasPermission_WithScopedLegalEntity_ShouldDenyAccessToDifferentEntity()
    {
        // Arrange
        var mockSpExecutor = new Mock<ISpExecutor>();
        var userId = Guid.NewGuid();
        var entityA = Guid.NewGuid();
        var entityB = Guid.NewGuid();

        var grants = new List<EffectivePermissionDto>
        {
            new()
            {
                PermissionCode = "org.legal_entity.edit",
                ScopeType = "LegalEntity",
                ScopeLegalEntityId = entityA
            }
        };

        mockSpExecutor.Setup(x => x.ExecuteStoredProcedureListAsync<EffectivePermissionDto>(
            "sp_Identity_User_GetEffectivePermissions",
            It.IsAny<object>(),
            It.IsAny<CancellationToken>()))
            .ReturnsAsync(grants);

        var resolver = new PermissionResolver(mockSpExecutor.Object);

        // Act
        var hasAccessToEntityA = await resolver.HasPermissionAsync(userId, "org.legal_entity.edit", entityA);
        var hasAccessToEntityB = await resolver.HasPermissionAsync(userId, "org.legal_entity.edit", entityB);

        // Assert
        hasAccessToEntityA.Should().BeTrue("Người dùng được cấp quyền tại Pháp nhân A");
        hasAccessToEntityB.Should().BeFalse("Người dùng KHÔNG được cấp quyền tại Pháp nhân B (Cross-entity isolation enforced)");
    }

    [Fact]
    public async Task HasPermission_WhenPermissionNotGranted_ShouldReturnFalse()
    {
        // Arrange
        var mockSpExecutor = new Mock<ISpExecutor>();
        var userId = Guid.NewGuid();

        var grants = new List<EffectivePermissionDto>
        {
            new() { PermissionCode = "org.legal_entity.view", ScopeType = "Global" }
        };

        mockSpExecutor.Setup(x => x.ExecuteStoredProcedureListAsync<EffectivePermissionDto>(
            "sp_Identity_User_GetEffectivePermissions",
            It.IsAny<object>(),
            It.IsAny<CancellationToken>()))
            .ReturnsAsync(grants);

        var resolver = new PermissionResolver(mockSpExecutor.Object);

        // Act
        var hasDeletePermission = await resolver.HasPermissionAsync(userId, "org.legal_entity.delete");

        // Assert
        hasDeletePermission.Should().BeFalse("Người dùng không có quyền delete, mặc định là deny-by-default");
    }

    [Fact]
    public async Task HasPermission_WithBusinessUnitScope_ShouldOnlyGrantMatchingUnit()
    {
        var mockSpExecutor = new Mock<ISpExecutor>();
        var userId = Guid.NewGuid();
        var unitA = Guid.NewGuid();
        var unitB = Guid.NewGuid();
        var grants = new List<EffectivePermissionDto>
        {
            new()
            {
                PermissionCode = "org.business_unit.edit",
                ScopeType = "BusinessUnit",
                ScopeBusinessUnitId = unitA
            }
        };
        mockSpExecutor.Setup(x => x.ExecuteStoredProcedureListAsync<EffectivePermissionDto>(
                "sp_Identity_User_GetEffectivePermissions",
                It.IsAny<object>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(grants);

        var resolver = new PermissionResolver(mockSpExecutor.Object);

        (await resolver.HasPermissionAsync(userId, "org.business_unit.edit", businessUnitId: unitA)).Should().BeTrue();
        (await resolver.HasPermissionAsync(userId, "org.business_unit.edit", businessUnitId: unitB)).Should().BeFalse();
    }

    [Fact]
    public async Task HasGlobalPermission_WithEntityScopedGrant_ShouldDeny()
    {
        var mockSpExecutor = new Mock<ISpExecutor>();
        var userId = Guid.NewGuid();
        mockSpExecutor.Setup(x => x.ExecuteStoredProcedureListAsync<EffectivePermissionDto>(
                "sp_Identity_User_GetEffectivePermissions",
                It.IsAny<object>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<EffectivePermissionDto>
            {
                new() { PermissionCode = "org.legal_entity.create", ScopeType = "LegalEntity", ScopeLegalEntityId = Guid.NewGuid() }
            });

        var resolver = new PermissionResolver(mockSpExecutor.Object);

        (await resolver.HasGlobalPermissionAsync(userId, "org.legal_entity.create")).Should().BeFalse();
    }

    /// <summary>
    /// Regression test cho lỗi cổng phân quyền ở tầng endpoint.
    ///
    /// Lỗi gốc: `PermissionAuthorizationHandler` gọi `HasPermissionAsync(userId, code)`
    /// KHÔNG truyền scope. Hàm đó chỉ khớp grant có ScopeType = "Global", nên user thuộc
    /// nhóm scoped (LegalEntity / BusinessUnit / Branch) bị từ chối 403 ở MỌI endpoint,
    /// dù nhóm đó đã được cấp đúng mã quyền.
    ///
    /// Hành vi đúng: cổng endpoint chỉ kiểm tra "có được cấp MÃ QUYỀN này không" (bất kỳ scope);
    /// việc thu hẹp theo pháp nhân cụ thể do tầng service đảm nhiệm.
    /// </summary>
    [Fact]
    public async Task HasAnyScopePermission_WithScopedGrant_ShouldReturnTrue()
    {
        var mockSpExecutor = new Mock<ISpExecutor>();
        var userId = Guid.NewGuid();
        var entityA = Guid.NewGuid();

        mockSpExecutor.Setup(x => x.ExecuteStoredProcedureListAsync<EffectivePermissionDto>(
                "sp_Identity_User_GetEffectivePermissions",
                It.IsAny<object>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<EffectivePermissionDto>
            {
                new()
                {
                    PermissionCode = "student.directory.manage",
                    ScopeType = "LegalEntity",
                    ScopeLegalEntityId = entityA
                }
            });

        var resolver = new PermissionResolver(mockSpExecutor.Object);

        (await resolver.HasAnyScopePermissionAsync(userId, "student.directory.manage"))
            .Should().BeTrue("user được cấp mã quyền ở scope LegalEntity vẫn phải qua được cổng endpoint");
    }

    [Fact]
    public async Task HasAnyScopePermission_WhenPermissionNotGranted_ShouldReturnFalse()
    {
        var mockSpExecutor = new Mock<ISpExecutor>();
        var userId = Guid.NewGuid();

        mockSpExecutor.Setup(x => x.ExecuteStoredProcedureListAsync<EffectivePermissionDto>(
                "sp_Identity_User_GetEffectivePermissions",
                It.IsAny<object>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<EffectivePermissionDto>
            {
                new() { PermissionCode = "org.legal_entity.view", ScopeType = "Global" }
            });

        var resolver = new PermissionResolver(mockSpExecutor.Object);

        (await resolver.HasAnyScopePermissionAsync(userId, "org.legal_entity.delete"))
            .Should().BeFalse("deny-by-default khi không được cấp mã quyền");
    }
}
