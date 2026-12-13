using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Services;
using ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;
using ShdOneErp.Infrastructure.Services.EOffice;

namespace ShdOneErp.Infrastructure.Extensions;

/// <summary>
/// Đăng ký DI của một lane Văn phòng số (thiết lập, văn thư, lịch họp, hành chính, bảng tin…).
/// Mỗi lane có đúng một lớp hiện thực interface này; <see cref="EOfficeModuleServiceExtensions.AddEOfficeModule"/>
/// tự tìm thấy — lane mới không sửa file dùng chung nào.
/// </summary>
public interface IEOfficeAreaRegistration
{
    void Register(IServiceCollection services, IConfiguration configuration);
}

public static class EOfficeModuleServiceExtensions
{
    /// <summary>Điểm vào duy nhất của module Văn phòng số: chạy mọi <see cref="IEOfficeAreaRegistration"/> trong assembly này.</summary>
    public static IServiceCollection AddEOfficeModule(this IServiceCollection services, IConfiguration configuration)
    {
        var areas = typeof(EOfficeModuleServiceExtensions).Assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(IEOfficeAreaRegistration).IsAssignableFrom(t))
            .OrderBy(t => t.FullName, StringComparer.Ordinal);

        foreach (var area in areas)
            ((IEOfficeAreaRegistration)Activator.CreateInstance(area, nonPublic: true)!).Register(services, configuration);

        return services;
    }
}

/// <summary>Văn phòng số — Thiết lập chung (EO-01).</summary>
internal sealed class EOfficeSettingRegistration : IEOfficeAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<IEOfficeSettingReadService, EOfficeSettingReadService>();
        services.AddScoped<IEOfficeSettingWriteService, EOfficeSettingWriteService>();
    }
}

/// <summary>Văn phòng số — nền tảng tệp đính kèm dùng chung (EO-M1). Mỗi lane đăng ký <see cref="IEOfficeAttachmentOwner"/> của mình.</summary>
internal sealed class EOfficeFileRegistration : IEOfficeAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddDataProtection();
        services.AddSingleton<IEOfficeMediaTokens, DataProtectionEOfficeMediaTokens>();
        services.AddSingleton<IEOfficeUploadChunkStore, LocalEOfficeUploadChunkStore>();
        services.AddScoped<IEOfficeFileReader, EOfficeFileReader>();
        services.AddScoped<EOfficeFileService>();
        services.AddScoped<IEOfficeFileService>(sp => sp.GetRequiredService<EOfficeFileService>());
        services.AddScoped<IEOfficeAttachmentLinker>(sp => sp.GetRequiredService<EOfficeFileService>());

        // EO-M2: bản xem trực tiếp (LibreOffice / FFmpeg trên máy chủ — ADR-014).
        services.AddSingleton<IEOfficeFileConverter, ProcessEOfficeFileConverter>();
        services.AddScoped<EOfficePreviewProcessor>();
        if (configuration.GetValue(EOfficePreviewHostedService.EnabledKey, true))
            services.AddHostedService<EOfficePreviewHostedService>();
    }
}

/// <summary>Văn phòng số — Bảng tin (EO-19..EO-25): service, đọc qua SP, chủ tệp đính kèm, thông báo qua outbox.</summary>
internal sealed class EOfficeNewsfeedRegistration : IEOfficeAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Newsfeed.INewsfeedReader, NewsfeedReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Newsfeed.INewsfeedService, ShdOneErp.Application.Modules.EOffice.Newsfeed.NewsfeedService>();
        services.AddScoped<IEOfficeAttachmentOwner, ShdOneErp.Application.Modules.EOffice.Newsfeed.NewsfeedPostAttachmentOwner>();
        services.AddScoped<IEOfficeAttachmentOwner, ShdOneErp.Application.Modules.EOffice.Newsfeed.NewsfeedCommentAttachmentOwner>();

        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Newsfeed.NewsfeedNotificationHandler>();
        AddHandler<ShdOneErp.Domain.Events.NewsfeedPostSubmittedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.NewsfeedPostReviewedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.NewsfeedPostPublishedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.NewsfeedCommentAddedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.NewsfeedPostRemovedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.NewsfeedContentReportedEvent>(services);
    }

    private static void AddHandler<TEvent>(IServiceCollection services) where TEvent : ShdOneErp.Domain.Common.IDomainEvent
        => services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<TEvent>>(sp =>
            (ShdOneErp.Application.Common.Events.IEventHandler<TEvent>)(object)
            sp.GetRequiredService<ShdOneErp.Application.Modules.EOffice.Newsfeed.NewsfeedNotificationHandler>());
}

/// <summary>Văn phòng số — Lịch công tác (EO-09..EO-11): service, đọc qua SP, chủ tệp đính kèm, thông báo qua outbox.</summary>
internal sealed class EOfficeCalendarRegistration : IEOfficeAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Calendar.ICalendarReader, CalendarReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Calendar.ICalendarService, ShdOneErp.Application.Modules.EOffice.Calendar.CalendarService>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Calendar.ICalendarWeeklyService, ShdOneErp.Application.Modules.EOffice.Calendar.CalendarWeeklyService>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Calendar.ICalendarDelegationService, ShdOneErp.Application.Modules.EOffice.Calendar.CalendarDelegationService>();
        services.AddScoped<IEOfficeAttachmentOwner, ShdOneErp.Application.Modules.EOffice.Calendar.CalendarEventAttachmentOwner>();

        // EO-11d: nhắc lịch trước giờ (LCT-16). Tắt bằng EOffice:CalendarReminder:Enabled=false.
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Calendar.ICalendarReminderService,
            ShdOneErp.Application.Modules.EOffice.Calendar.CalendarReminderService>();
        if (configuration.GetValue(CalendarReminderHostedService.EnabledKey, true))
            services.AddHostedService<CalendarReminderHostedService>();
        // EO-08: nhắc hạn xử lý văn bản đến.
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IIncomingDocumentDueReminderService,
            ShdOneErp.Application.Modules.EOffice.Documents.IncomingDocumentDueReminderService>();
        if (configuration.GetValue(IncomingDocumentDueReminderHostedService.EnabledKey, true))
            services.AddHostedService<IncomingDocumentDueReminderHostedService>();

        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Calendar.CalendarNotificationHandler>();
        AddHandler<ShdOneErp.Domain.Events.CalendarEventScheduledEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.CalendarEventChangedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.CalendarEventCancelledEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.CalendarEventRespondedEvent>(services);
    }

    private static void AddHandler<TEvent>(IServiceCollection services) where TEvent : ShdOneErp.Domain.Common.IDomainEvent
        => services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<TEvent>>(sp =>
            (ShdOneErp.Application.Common.Events.IEventHandler<TEvent>)(object)
            sp.GetRequiredService<ShdOneErp.Application.Modules.EOffice.Calendar.CalendarNotificationHandler>());
}

/// <summary>Văn phòng số — Hành chính: văn phòng phẩm (EO-13, EO-14): service, đọc qua SP, thông báo qua outbox.</summary>
internal sealed class EOfficeStationeryRegistration : IEOfficeAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Stationery.IStationeryReader, StationeryReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Stationery.IStationeryService, ShdOneErp.Application.Modules.EOffice.Stationery.StationeryService>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Stationery.StationeryNotificationHandler>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Stationery.IStationeryItemImportService, ShdOneErp.Application.Modules.EOffice.Stationery.StationeryItemImportService>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Stationery.IStationeryReportReader, StationeryReportReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Stationery.IStationeryReportService, ShdOneErp.Application.Modules.EOffice.Stationery.StationeryReportService>();
        AddHandler<ShdOneErp.Domain.Events.StationeryRequestSubmittedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.StationeryRequestDecidedEvent>(services);
    }

    private static void AddHandler<TEvent>(IServiceCollection services) where TEvent : ShdOneErp.Domain.Common.IDomainEvent
        => services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<TEvent>>(sp =>
            (ShdOneErp.Application.Common.Events.IEventHandler<TEvent>)(object)
            sp.GetRequiredService<ShdOneErp.Application.Modules.EOffice.Stationery.StationeryNotificationHandler>());
}

/// <summary>Tổng quan Văn phòng số (EO-15): ô đếm qua một SP.</summary>
internal sealed class EOfficeOverviewRegistration : IEOfficeAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Overview.IEOfficeOverviewReader, EOfficeOverviewReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Overview.IEOfficeOverviewService, ShdOneErp.Application.Modules.EOffice.Overview.EOfficeOverviewService>();
    }
}

/// <summary>Văn phòng số — Văn thư (EO-02..08): thiết lập sổ và loại văn bản.</summary>
internal sealed class EOfficeDocumentRegistration : IEOfficeAreaRegistration
{
    public void Register(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IDocumentSetupReader, DocumentSetupReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IDocumentSetupService, ShdOneErp.Application.Modules.EOffice.Documents.DocumentSetupService>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IIncomingDocumentReader, IncomingDocumentReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IIncomingDocumentService, ShdOneErp.Application.Modules.EOffice.Documents.IncomingDocumentService>();
        services.AddScoped<IEOfficeAttachmentOwner, ShdOneErp.Application.Modules.EOffice.Documents.IncomingDocumentAttachmentOwner>();

        // EO-04: phân công và xử lý văn bản đến, tệp kết quả, thông báo qua outbox.
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IIncomingDocumentWorkflowService,
            ShdOneErp.Application.Modules.EOffice.Documents.IncomingDocumentWorkflowService>();
        services.AddScoped<IEOfficeAttachmentOwner, ShdOneErp.Application.Modules.EOffice.Documents.IncomingDocumentResultAttachmentOwner>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IncomingDocumentNotificationHandler>();
        AddHandler<ShdOneErp.Domain.Events.IncomingDocumentAssignedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.IncomingDocumentReturnedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.IncomingDocumentDueChangedEvent>(services);
        AddHandler<ShdOneErp.Domain.Events.IncomingDocumentCompletedEvent>(services);

        // EO-05: dự thảo văn bản đi / nội bộ, duyệt tuần tự.
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IOutgoingDocumentReader, OutgoingDocumentReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IOutgoingDocumentService,
            ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentService>();
        services.AddScoped<IEOfficeAttachmentOwner, ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentAttachmentOwner>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentNotificationHandler>();
        AddHandler<ShdOneErp.Domain.Events.OutgoingDocumentApprovalRequestedEvent, ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentNotificationHandler>(services);
        AddHandler<ShdOneErp.Domain.Events.OutgoingDocumentReturnedEvent, ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentNotificationHandler>(services);
        AddHandler<ShdOneErp.Domain.Events.OutgoingDocumentApprovedEvent, ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentNotificationHandler>(services);

        // EO-07: ô đếm theo trạng thái, xuất sổ văn bản.
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IDocumentRegisterReader, DocumentRegisterReader>();
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IDocumentRegisterService,
            ShdOneErp.Application.Modules.EOffice.Documents.DocumentRegisterService>();

        // EO-06: văn thư cấp số, phát hành, trả lại người soạn.
        services.AddScoped<ShdOneErp.Application.Modules.EOffice.Documents.IOutgoingDocumentIssueService,
            ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentIssueService>();
        services.AddScoped<IEOfficeAttachmentOwner, ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentSignedAttachmentOwner>();
        AddHandler<ShdOneErp.Domain.Events.OutgoingDocumentIssuedEvent, ShdOneErp.Application.Modules.EOffice.Documents.OutgoingDocumentNotificationHandler>(services);
    }

    private static void AddHandler<TEvent>(IServiceCollection services) where TEvent : ShdOneErp.Domain.Common.IDomainEvent
        => AddHandler<TEvent, ShdOneErp.Application.Modules.EOffice.Documents.IncomingDocumentNotificationHandler>(services);

    private static void AddHandler<TEvent, THandler>(IServiceCollection services)
        where TEvent : ShdOneErp.Domain.Common.IDomainEvent
        where THandler : class
        => services.AddScoped<ShdOneErp.Application.Common.Events.IEventHandler<TEvent>>(sp =>
            (ShdOneErp.Application.Common.Events.IEventHandler<TEvent>)(object)sp.GetRequiredService<THandler>());
}
