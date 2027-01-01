using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — Bảng tin (EO-19..EO-25).
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeNewsfeedCategory> EOfficeNewsfeedCategories => Set<EOfficeNewsfeedCategory>();
    public DbSet<EOfficeNewsfeedPost> EOfficeNewsfeedPosts => Set<EOfficeNewsfeedPost>();
    public DbSet<EOfficeNewsfeedPostAudience> EOfficeNewsfeedPostAudiences => Set<EOfficeNewsfeedPostAudience>();
    public DbSet<EOfficeNewsfeedPostVersion> EOfficeNewsfeedPostVersions => Set<EOfficeNewsfeedPostVersion>();
    public DbSet<EOfficeNewsfeedReaction> EOfficeNewsfeedReactions => Set<EOfficeNewsfeedReaction>();
    public DbSet<EOfficeNewsfeedComment> EOfficeNewsfeedComments => Set<EOfficeNewsfeedComment>();
    public DbSet<EOfficeNewsfeedView> EOfficeNewsfeedViews => Set<EOfficeNewsfeedView>();
    public DbSet<EOfficeNewsfeedReadConfirmation> EOfficeNewsfeedReadConfirmations => Set<EOfficeNewsfeedReadConfirmation>();
    public DbSet<EOfficeNewsfeedReport> EOfficeNewsfeedReports => Set<EOfficeNewsfeedReport>();
}
