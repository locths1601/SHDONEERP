using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using Xunit;

namespace ShdOneErp.Tests.Application;

public class StudentAvatarValidatorTests
{
    [Theory]
    [InlineData(".png")]
    [InlineData(".jpg")]
    [InlineData(".jpeg")]
    [InlineData(".webp")]
    public void AllowedExtensions_ContainsExpectedImageFormats(string ext)
    {
        Assert.Contains(ext, StudentAvatarValidator.AllowedExtensions);
    }

    [Fact]
    public void MaxAvatarSizeBytes_IsFiveMegaBytes()
    {
        Assert.Equal(5 * 1024 * 1024, StudentAvatarValidator.MaxAvatarSizeBytes);
    }

    [Fact]
    public void IsValidSignature_ValidPngHeader_ReturnsTrue()
    {
        byte[] pngHeader = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00 };
        Assert.True(StudentAvatarValidator.IsValidSignature(".png", pngHeader));
        Assert.True(StudentAvatarValidator.IsValidSignature(".PNG", pngHeader));
    }

    [Fact]
    public void IsValidSignature_ValidJpegHeader_ReturnsTrue()
    {
        byte[] jpegHeader = { 0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46 };
        Assert.True(StudentAvatarValidator.IsValidSignature(".jpg", jpegHeader));
        Assert.True(StudentAvatarValidator.IsValidSignature(".jpeg", jpegHeader));
        Assert.True(StudentAvatarValidator.IsValidSignature(".JPG", jpegHeader));
    }

    [Fact]
    public void IsValidSignature_ValidWebpHeader_ReturnsTrue()
    {
        // RIFF .... WEBP
        byte[] webpHeader = {
            0x52, 0x49, 0x46, 0x46, // RIFF
            0x24, 0x00, 0x00, 0x00, // Size
            0x57, 0x45, 0x42, 0x50, // WEBP
            0x56, 0x50, 0x38, 0x20  // VP8
        };
        Assert.True(StudentAvatarValidator.IsValidSignature(".webp", webpHeader));
    }

    [Fact]
    public void IsValidSignature_MismatchedHeader_ReturnsFalse()
    {
        byte[] fakePng = { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34 }; // %PDF-1.4
        Assert.False(StudentAvatarValidator.IsValidSignature(".png", fakePng));
        Assert.False(StudentAvatarValidator.IsValidSignature(".jpg", fakePng));
    }

    [Theory]
    [InlineData(".exe")]
    [InlineData(".pdf")]
    [InlineData(".doc")]
    [InlineData("")]
    public void IsValidSignature_UnsupportedExtension_ReturnsFalse(string ext)
    {
        byte[] pngHeader = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };
        Assert.False(StudentAvatarValidator.IsValidSignature(ext, pngHeader));
    }
}
