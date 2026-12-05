using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Party;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// HRM-EMP-001 bước E1 — kiểm tra trùng (Party360) và công thức mã nhân viên (HRM). Schema: migration 0046.

public class PartyDuplicateRuleConfiguration : IEntityTypeConfiguration<PartyDuplicateRule>
{
    public void Configure(EntityTypeBuilder<PartyDuplicateRule> builder)
    {
        builder.ToTable("Party_DuplicateRules");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).IsRequired().HasMaxLength(50);
        builder.Property(x => x.Name).IsRequired().HasMaxLength(200);
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.Criteria).IsRequired().HasMaxLength(200);
        builder.Property(x => x.Action).IsRequired().HasMaxLength(10);
        builder.Property(x => x.OverridePermission).HasMaxLength(100);
        builder.Property(x => x.AppliesTo).IsRequired().HasMaxLength(200);
        builder.Property(x => x.SearchIn).IsRequired().HasMaxLength(200);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.CriteriaList);
        builder.Ignore(x => x.ParsedCriteria);
        builder.Ignore(x => x.AppliesToList);
        builder.Ignore(x => x.SearchInList);

        builder.HasMany(x => x.Overrides)
            .WithOne()
            .HasForeignKey(o => o.RuleId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Overrides).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class PartyDuplicateRuleOverrideConfiguration : IEntityTypeConfiguration<PartyDuplicateRuleOverride>
{
    public void Configure(EntityTypeBuilder<PartyDuplicateRuleOverride> builder)
    {
        builder.ToTable("Party_DuplicateRuleOverrides");
        builder.HasKey(x => x.Id);
        // Thêm qua navigation của quy tắc: Id do domain sinh nên phải coi là bản ghi mới (xem ContractAmendment).
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Action).IsRequired().HasMaxLength(10);
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}

public class PartyDuplicateDecisionConfiguration : IEntityTypeConfiguration<PartyDuplicateDecision>
{
    public void Configure(EntityTypeBuilder<PartyDuplicateDecision> builder)
    {
        builder.ToTable("Party_DuplicateDecisions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Context).IsRequired().HasMaxLength(50);
        builder.Property(x => x.Decision).IsRequired().HasMaxLength(30);
        builder.Property(x => x.RuleCodes).HasMaxLength(400);
        builder.Property(x => x.Reason).HasMaxLength(500);
    }
}

public class EmployeeCodeRuleConfiguration : IEntityTypeConfiguration<EmployeeCodeRule>
{
    public void Configure(EntityTypeBuilder<EmployeeCodeRule> builder)
    {
        builder.ToTable("Hrm_EmployeeCodeRules");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).IsRequired().HasMaxLength(200);
        builder.Property(x => x.Pattern).IsRequired().HasMaxLength(100);
        builder.Property(x => x.SequenceScope).IsRequired().HasMaxLength(10);
        builder.Property(x => x.SequenceReset).IsRequired().HasMaxLength(10);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.RequiresBranch);
    }
}

public class EmployeeCodeSequenceConfiguration : IEntityTypeConfiguration<EmployeeCodeSequence>
{
    public void Configure(EntityTypeBuilder<EmployeeCodeSequence> builder)
    {
        builder.ToTable("Hrm_EmployeeCodeSequences");
        builder.HasKey(x => x.ScopeKey);
        builder.Property(x => x.ScopeKey).HasMaxLength(100).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
    }
}
