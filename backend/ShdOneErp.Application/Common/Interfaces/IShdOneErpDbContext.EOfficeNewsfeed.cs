using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của Văn phòng số — Bảng tin (EO-19..EO-25).
public partial interface IShdOneErpDbContext
{
    DbSet<EOfficeNewsfeedCategory> EOfficeNewsfeedCategories { get; }
    DbSet<EOfficeNewsfeedPost> EOfficeNewsfeedPosts { get; }
    DbSet<EOfficeNewsfeedPostAudience> EOfficeNewsfeedPostAudiences { get; }
    DbSet<EOfficeNewsfeedPostVersion> EOfficeNewsfeedPostVersions { get; }
    DbSet<EOfficeNewsfeedReaction> EOfficeNewsfeedReactions { get; }
    DbSet<EOfficeNewsfeedComment> EOfficeNewsfeedComments { get; }
    DbSet<EOfficeNewsfeedView> EOfficeNewsfeedViews { get; }
    DbSet<EOfficeNewsfeedReadConfirmation> EOfficeNewsfeedReadConfirmations { get; }
    DbSet<EOfficeNewsfeedReport> EOfficeNewsfeedReports { get; }
}
