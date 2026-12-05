using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Bản nháp đợt biến động hàng loạt (migration 20261201_0085, HRM_BULK_ACTION_P0_SPEC §3).</summary>
public class HrActionBatchDraftConfiguration : IEntityTypeConfiguration<HrActionBatchDraft>
{
    public void Configure(EntityTypeBuilder<HrActionBatchDraft> builder)
    {
        builder.ToTable("Hrm_HrActionBatchDrafts");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Title).HasMaxLength(HrActionBatchDraft.MaxTitleLength).IsRequired();
        builder.Property(x => x.SystemAction).HasMaxLength(HrActionBatchDraft.MaxSystemActionLength);
        builder.Property(x => x.PayloadJson).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.OwnerUserId, x.UpdatedAtUtc }).IsDescending(false, true);
    }
}
