using System.Net;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace eClinic.FunctionalTests;

public sealed class HealthCheckFunctionalTests(
    WebApplicationFactory<eClinic.Identity.Api.Program> identityFactory,
    WebApplicationFactory<eClinic.TenantManagement.Api.Program> tenantFactory,
    WebApplicationFactory<eClinic.PlatformAdministration.Api.Program> platformFactory,
    WebApplicationFactory<eClinic.ReportingManagement.Api.Program> reportingFactory,
    WebApplicationFactory<eClinic.AuditLogging.Api.Program> auditFactory,
    WebApplicationFactory<eClinic.FileManagement.Api.Program> fileFactory)
    : IClassFixture<WebApplicationFactory<eClinic.Identity.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.TenantManagement.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.PlatformAdministration.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.ReportingManagement.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.AuditLogging.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.FileManagement.Api.Program>>
{
    [Fact]
    public async Task HealthEndpoints_ShouldReturnOk()
    {
        (await identityFactory.CreateClient().GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await tenantFactory.CreateClient().GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await platformFactory.CreateClient().GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await reportingFactory.CreateClient().GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await auditFactory.CreateClient().GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await fileFactory.CreateClient().GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
    }
}
