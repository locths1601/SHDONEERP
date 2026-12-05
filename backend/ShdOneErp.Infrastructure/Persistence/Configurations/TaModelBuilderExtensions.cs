using Microsoft.EntityFrameworkCore;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public static class TaModelBuilderExtensions
{
    private const string TaEntityNamespace = "ShdOneErp.Domain.Entities.Ta";

    /// <summary>
    /// Điểm vào duy nhất cho ánh xạ EF của module TA: áp mọi <see cref="IEntityTypeConfiguration{TEntity}"/> trong assembly này
    /// mà entity thuộc <c>ShdOneErp.Domain.Entities.Ta</c>. Một khu vực TA mới chỉ cần thêm file
    /// <c>Configurations/Ta{Area}Configurations.cs</c> (lớp cấu hình phải có constructor public không tham số).
    /// </summary>
    public static ModelBuilder ApplyTaConfigurations(this ModelBuilder modelBuilder)
        => modelBuilder.ApplyConfigurationsFromAssembly(typeof(TaModelBuilderExtensions).Assembly, IsTaConfiguration);

    private static bool IsTaConfiguration(Type type)
        => type.GetInterfaces().Any(i => i.IsGenericType
            && i.GetGenericTypeDefinition() == typeof(IEntityTypeConfiguration<>)
            && IsTaEntity(i.GenericTypeArguments[0]));

    private static bool IsTaEntity(Type entity)
        => entity.Namespace == TaEntityNamespace
           || entity.Namespace?.StartsWith(TaEntityNamespace + ".", StringComparison.Ordinal) == true;
}
