using System.Text;
using FluentValidation;
using FluentValidation.AspNetCore;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Serilog;
using ShdOneErp.Api.Authorization;
using ShdOneErp.Api.Middlewares;
using ShdOneErp.Application.Modules.Identity.Validators;
using ShdOneErp.Application.Modules.Organization.Validators;
using ShdOneErp.Application.Modules.Party360.Validators;
using ShdOneErp.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

// 0. Configure Serilog structured logging
builder.Host.UseSerilog((context, services, configuration) => configuration
    .ReadFrom.Configuration(context.Configuration)
    .Enrich.FromLogContext()
    .WriteTo.Console());

// 1. Add Infrastructure & Application Services
builder.Services.AddInfrastructure(builder.Configuration);

// 2. Register FluentValidators
builder.Services.AddValidatorsFromAssemblyContaining<LoginRequestValidator>();
builder.Services.AddValidatorsFromAssemblyContaining<CreateLegalEntityValidator>();
builder.Services.AddValidatorsFromAssemblyContaining<CreatePersonPartyValidator>();
builder.Services.AddFluentValidationAutoValidation();

// 3. Configure JWT Authentication
var jwtSecret = builder.Configuration["Jwt:Secret"] 
    ?? Environment.GetEnvironmentVariable("JWT_SECRET");

if (string.IsNullOrWhiteSpace(jwtSecret) || Encoding.UTF8.GetByteCount(jwtSecret) < 32)
{
    throw new InvalidOperationException("Jwt:Secret phải được cấu hình bằng secret an toàn có tối thiểu 32 byte.");
}

var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "ShdOneErpApi";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "ShdOneErpClient";

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = false;
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwtIssuer,
        ValidAudience = jwtAudience,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
        ClockSkew = TimeSpan.Zero
    };
    options.Events = new JwtBearerEvents
    {
        // Review 27/11 Critical #1: tài khoản đã khóa / đã đặt lại mật khẩu → token cũ bị từ chối ngay (401),
        // kể cả ở endpoint chỉ có [Authorize] không qua policy quyền.
        OnTokenValidated = async context =>
        {
            var principal = context.Principal;
            var sub = principal?.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? principal?.FindFirst("sub")?.Value;
            if (!Guid.TryParse(sub, out var userId))
            {
                context.Fail("SESSION_INVALID");
                return;
            }
            DateTime? issuedAt = long.TryParse(principal?.FindFirst("iat")?.Value, out var iat)
                ? DateTimeOffset.FromUnixTimeSeconds(iat).UtcDateTime
                : null;
            var validator = context.HttpContext.RequestServices.GetRequiredService<ShdOneErp.Infrastructure.Authentication.UserSessionValidator>();
            if (!await validator.IsValidAsync(userId, issuedAt, context.HttpContext.RequestAborted))
                context.Fail("SESSION_REVOKED");
        },
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"].FirstOrDefault()
                ?? context.Request.Query["token"].FirstOrDefault();
            if (!string.IsNullOrEmpty(accessToken))
            {
                var reqPath = context.Request.Path;
                if (reqPath.StartsWithSegments("/api/v1/students") || reqPath.StartsWithSegments("/api/v1/documents"))
                {
                    context.Token = accessToken;
                }
            }
            return Task.CompletedTask;
        }
    };
});

// 4. Configure Direct GBAC Authorization
builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
builder.Services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();

// 5. Add Controllers & CORS
builder.Services.AddControllers()
    .ConfigureApiBehaviorOptions(options =>
    {
        // Chuẩn hoá lỗi validation do MVC/FluentValidation sinh ở tầng model binding
        // về đúng envelope của hệ thống: { success:false, error:{ code, message, details }, traceId }.
        // Mặc định ASP.NET trả ProblemDetails (type/title/status/errors) khiến frontend
        // không đọc được error.code / error.details / traceId.
        options.InvalidModelStateResponseFactory = context =>
        {
            var details = context.ModelState
                .Where(kvp => kvp.Value?.Errors.Count > 0)
                .SelectMany(kvp => kvp.Value!.Errors.Select(e => new
                {
                    field = kvp.Key,
                    message = string.IsNullOrWhiteSpace(e.ErrorMessage)
                        ? "Giá trị không hợp lệ."
                        : e.ErrorMessage
                }))
                .ToList();

            var traceId = System.Diagnostics.Activity.Current?.Id ?? context.HttpContext.TraceIdentifier;

            return new BadRequestObjectResult(new
            {
                success = false,
                error = new
                {
                    code = "VALIDATION_ERROR",
                    message = "Dữ liệu gửi lên không vượt qua kiểm tra tính hợp lệ.",
                    details
                },
                traceId
            });
        };
    });
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        var allowedOrigins = new List<string>
        {
            "http://localhost:3111", "http://localhost:3112", "http://localhost:3000"
        };

        var configuredOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>();
        if (configuredOrigins is { Length: > 0 })
        {
            allowedOrigins.AddRange(configuredOrigins);
        }

        policy.WithOrigins(allowedOrigins.Distinct().ToArray())
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials()
              // Frontend chạy khác cổng với API: không khai báo thì trình duyệt giấu các header này,
              // tệp tải về mất tên file chuẩn do máy chủ đặt và mất số tệp trong ZIP.
              .WithExposedHeaders("Content-Disposition", "X-File-Count")
              // Mọi request có header Authorization đều kèm một OPTIONS preflight; cho trình duyệt
              // ghi nhớ kết quả để không nhân đôi số round-trip mỗi lần tải màn hình.
              .SetPreflightMaxAge(TimeSpan.FromHours(2));
    });
});

// 6. Configure Swagger with JWT Support
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "SHD OneERP API",
        Version = "v1",
        Description = "Hệ sinh thái quản trị ERP đa công ty SHD Corp - .NET 10 Modular Monolith"
    });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "Nhập JWT Token theo định dạng: Bearer {token}",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// 7. Middlewares
app.UseMiddleware<GlobalExceptionHandlerMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "SHD OneERP API v1");
    });
}

app.UseCors("AllowFrontend");
app.UseAuthentication();
app.UseMiddleware<ShdOneErp.Api.Authorization.PasswordChangeRequiredMiddleware>();
app.UseAuthorization();
app.MapControllers();

app.Run();
