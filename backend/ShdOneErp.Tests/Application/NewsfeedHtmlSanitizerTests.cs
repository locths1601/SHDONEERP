using FluentAssertions;
using ShdOneErp.Application.Modules.EOffice.Newsfeed;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>BT-F01 — nội dung bài được lọc HTML an toàn (chống XSS), và vòng đời bài ở tầng Domain.</summary>
public class NewsfeedHtmlSanitizerTests
{
    [Theory]
    [InlineData("<p>Chào <strong>cả</strong> <em>nhà</em></p>", "<p>Chào <b>cả</b> <i>nhà</i></p>")]
    [InlineData("<div>Dòng 1</div><div>Dòng 2<br></div>", "<p>Dòng 1</p><p>Dòng 2<br></p>")]
    [InlineData("<ul><li>Một<li>Hai</ul>", "<ul><li>Một<li>Hai</li></li></ul>")]
    [InlineData("<span style=\"color:red\">Đỏ</span>", "Đỏ")]
    [InlineData("<p>Chưa đóng <b>đậm", "<p>Chưa đóng <b>đậm</b></p>")]
    [InlineData("a < b &amp; c > d", "a &lt; b &amp; c &gt; d")]
    [InlineData("Tôi &amp; bạn", "Tôi &amp; bạn")]
    public void KeepsAllowedFormatting(string input, string expected)
        => NewsfeedHtmlSanitizer.Sanitize(input).Html.Should().Be(expected);

    [Theory]
    [InlineData("<script>alert(1)</script>Xin chào", "Xin chào")]
    [InlineData("<p onclick=\"alert(1)\" style=\"x\">Bấm</p>", "<p>Bấm</p>")]
    [InlineData("<img src=x onerror=alert(1)>Ảnh", "Ảnh")]
    [InlineData("<a href=\"javascript:alert(1)\">Link</a>", "Link")]
    [InlineData("<a href=\"JaVaScRiPt&#58;alert(1)\">Link</a>", "Link")]
    [InlineData("<a href=\"data:text/html;base64,PHNjcmlwdD4=\">Link</a>", "Link")]
    [InlineData("<iframe src=\"https://x\"></iframe>Sau", "Sau")]
    [InlineData("<svg><script>alert(1)</script></svg>Sau", "Sau")]
    [InlineData("<style>body{}</style><p>Sau</p>", "<p>Sau</p>")]
    [InlineData("<p title=\"</p><script>alert(1)</script>\">X</p>", "<p>X</p>")]
    [InlineData("<<script>alert(1)//<</script>", "&lt;")]
    [InlineData("<!-- <script>alert(1)</script> -->Sau", "Sau")]
    [InlineData("</div></body><b>X</b>", "<b>X</b>")]
    public void RemovesEverythingThatCouldRunScript(string input, string expected)
        => NewsfeedHtmlSanitizer.Sanitize(input).Html.Should().Be(expected);

    [Fact]
    public void Links_KeepOnlyASafeHref_AndOpenInANewTab()
    {
        var html = NewsfeedHtmlSanitizer.Sanitize("<a href=\"https://shd.vn/a?b=1&amp;c=2\" onclick=\"x\" class=\"y\">SHD</a>").Html;
        html.Should().Be("<a href=\"https://shd.vn/a?b=1&amp;c=2\" target=\"_blank\" rel=\"noopener noreferrer nofollow\">SHD</a>");
        NewsfeedHtmlSanitizer.Sanitize("<a href='mailto:hr@shd.vn'>HR</a>").Html.Should().Contain("href=\"mailto:hr@shd.vn\"");
        NewsfeedHtmlSanitizer.Sanitize("<a href=\"https://a\" ><a href=\"https://b\">lồng</a></a>").Html
            .Should().Be("<a href=\"https://a/\" target=\"_blank\" rel=\"noopener noreferrer nofollow\">lồng</a>");
    }

    [Fact]
    public void ExtractsPlainTextForSearchAndPreview()
    {
        var (_, text) = NewsfeedHtmlSanitizer.Sanitize("<p>Dòng&nbsp;một</p><ul><li>A</li><li>B</li></ul><script>x</script>");
        text.Should().Be("Dòng một\nA\nB");
        NewsfeedHtmlSanitizer.Sanitize(null).Should().Be((string.Empty, string.Empty));
    }

    private static EOfficeNewsfeedPost NewPost(DateTime? publishAt = null) => new(Guid.NewGuid(), Guid.NewGuid(),
        new NewsfeedPostContent(Guid.NewGuid(), "Tiêu đề", "<p>x</p>", "x", NewsfeedAudienceTypes.All, Array.Empty<Guid>(), publishAt, false, true, true));

    [Fact]
    public void Post_Lifecycle_DraftPendingPublishedRemoved()
    {
        var now = DateTime.UtcNow;
        var post = NewPost();
        post.Status.Should().Be(NewsfeedPostStatuses.Draft);
        post.Submit(needsReview: true, now);
        post.Status.Should().Be(NewsfeedPostStatuses.Pending);
        post.Approve(Guid.NewGuid(), now);
        post.Status.Should().Be(NewsfeedPostStatuses.Published);
        post.PublishedAtUtc.Should().Be(now);

        var again = () => post.Approve(Guid.NewGuid(), now);
        again.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("NEWSFEED_POST_ALREADY_PROCESSED");

        post.SetPinned(true, now);
        post.Remove(Guid.NewGuid(), "Hết hạn", now);
        post.Status.Should().Be(NewsfeedPostStatuses.Removed);
        post.IsPinned.Should().BeFalse("bài gỡ thì bỏ ghim");
        var edit = () => post.Edit(new NewsfeedPostContent(post.CategoryId, "X", "", "", NewsfeedAudienceTypes.All, Array.Empty<Guid>(), null, false, true, true));
        edit.Should().Throw<BusinessRuleViolationException>();
    }

    [Fact]
    public void Post_AudienceOtherThanAll_NeedsTargets_AndTargetsAreSynced()
    {
        var targets = new[] { Guid.NewGuid(), Guid.NewGuid() };
        var create = () => new EOfficeNewsfeedPost(Guid.NewGuid(), Guid.NewGuid(),
            new NewsfeedPostContent(Guid.NewGuid(), "T", "", "", NewsfeedAudienceTypes.OrgUnit, Array.Empty<Guid>(), null, false, true, true));
        create.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("NEWSFEED_INVALID_AUDIENCE");

        var post = new EOfficeNewsfeedPost(Guid.NewGuid(), Guid.NewGuid(),
            new NewsfeedPostContent(Guid.NewGuid(), "T", "", "", NewsfeedAudienceTypes.OrgUnit, targets, null, false, true, true));
        post.Audiences.Select(a => a.TargetId).Should().BeEquivalentTo(targets);
        post.Audiences.Should().OnlyContain(a => a.PostId == post.Id);

        post.Edit(new NewsfeedPostContent(post.CategoryId, "T", "", "", NewsfeedAudienceTypes.All, targets, null, false, true, true));
        post.Audiences.Should().BeEmpty("gửi toàn SHD thì không giữ danh sách");
    }

    [Fact]
    public void Post_PastScheduleIsDroppedOnSubmit_FutureScheduleWaits()
    {
        var now = DateTime.UtcNow;
        var late = NewPost(now.AddMinutes(-5));
        late.Submit(needsReview: false, now);
        late.Status.Should().Be(NewsfeedPostStatuses.Published);
        late.PublishAtUtc.Should().BeNull();

        var scheduled = NewPost(now.AddHours(3));
        scheduled.Submit(needsReview: false, now);
        scheduled.Status.Should().Be(NewsfeedPostStatuses.Scheduled);
        scheduled.IsLiveAt(now).Should().BeFalse();
        scheduled.IsLiveAt(now.AddHours(4)).Should().BeTrue();
    }

    [Fact]
    public void Comment_HideNeedsAReason_DeletedCannotBeEdited()
    {
        var comment = new EOfficeNewsfeedComment(Guid.NewGuid(), null, Guid.NewGuid(), "  Hay  ", hasAttachments: false);
        comment.Content.Should().Be("Hay");
        var hide = () => comment.Hide(Guid.NewGuid(), " ", DateTime.UtcNow);
        hide.Should().Throw<BusinessRuleViolationException>();
        comment.Delete();
        var edit = () => comment.Edit("Sửa", false);
        edit.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("NEWSFEED_COMMENT_DELETED");
        var empty = () => new EOfficeNewsfeedComment(Guid.NewGuid(), null, Guid.NewGuid(), "", hasAttachments: false);
        empty.Should().Throw<BusinessRuleViolationException>();
        new EOfficeNewsfeedComment(Guid.NewGuid(), null, Guid.NewGuid(), "", hasAttachments: true).Content.Should().BeEmpty("chỉ có ảnh");
    }
}
