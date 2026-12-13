"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import { ApiError } from "@/lib/api";
import { getDashboard, type HealthCheckOut } from "@/lib/extras-api";
import type { HostedZoneSummary } from "@/lib/zones-api";

function formatHealthCheckEndpoint(hc: HealthCheckOut): string {
  const host = hc.domain_name || hc.ip_address;
  if (!host) {
    return hc.type === "CALCULATED" ? "Calculated" : "-";
  }
  const portPart = hc.port !== null && hc.port !== undefined ? `:${hc.port}` : "";
  const pathPart = hc.resource_path
    ? hc.resource_path.startsWith("/")
      ? hc.resource_path
      : `/${hc.resource_path}`
    : "";
  return `${host}${portPart}${pathPart}`;
}

export default function DashboardPage() {
  const router = useRouter();

  const dashboardQuery = useQuery({
    queryKey: ["dashboard"],
    queryFn: getDashboard,
  });

  const navigateTo = useCallback(
    (href: string) => {
      router.push(href);
    },
    [router],
  );

  const renderMetricLink = useCallback(
    (count: number, href: string, ariaLabel: string) => (
      <Link
        variant="primary"
        fontSize="heading-m"
        href={href}
        ariaLabel={ariaLabel}
        onFollow={(event) => {
          event.preventDefault();
          navigateTo(href);
        }}
      >
        {count}
      </Link>
    ),
    [navigateTo],
  );

  const recentZoneColumns = useMemo<
    TableProps.ColumnDefinition<HostedZoneSummary>[]
  >(
    () => [
      {
        id: "name",
        header: "Hosted zone name",
        isRowHeader: true,
        cell: (zone) => (
          <Link
            href={`/route53/v2/hostedzones/${zone.id}`}
            onFollow={(event) => {
              event.preventDefault();
              navigateTo(`/route53/v2/hostedzones/${zone.id}`);
            }}
          >
            {zone.name}
          </Link>
        ),
      },
      {
        id: "type",
        header: "Type",
        cell: (zone) => (zone.is_private ? "Private" : "Public"),
      },
      {
        id: "record_count",
        header: "Record count",
        cell: (zone) => zone.record_count,
      },
    ],
    [navigateTo],
  );

  const healthCheckColumns = useMemo<
    TableProps.ColumnDefinition<HealthCheckOut>[]
  >(
    () => [
      {
        id: "name",
        header: "Name",
        isRowHeader: true,
        cell: (hc) => hc.name,
      },
      {
        id: "type",
        header: "Type",
        cell: (hc) => hc.type,
      },
      {
        id: "endpoint",
        header: "Endpoint",
        cell: (hc) => formatHealthCheckEndpoint(hc),
      },
      {
        id: "status",
        header: "Status",
        cell: (hc) => (
          <StatusIndicator
            type={hc.status === "Healthy" ? "success" : "error"}
          >
            {hc.status}
          </StatusIndicator>
        ),
      },
    ],
    [],
  );

  const counts = dashboardQuery.data?.counts;
  const recentZones = dashboardQuery.data?.recent_zones ?? [];
  const healthChecks = dashboardQuery.data?.health_checks ?? [];

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Monitor DNS management, health checks, domains, Resolver, and DNS Firewall resources." // UNVERIFIED-UI
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                onClick={() => navigateTo("/route53/v2/domains/registered")}
              >
                Register domain
              </Button>
              <Button onClick={() => navigateTo("/route53/v2/health-checks")}>
                Create health check
              </Button>
              <Button
                variant="primary"
                onClick={() => navigateTo("/route53/v2/hostedzones/create")}
              >
                Create hosted zone
              </Button>
            </SpaceBetween>
          }
        >
          Route 53 Dashboard
        </Header>
      }
    >
      {dashboardQuery.isLoading ? (
        <Container>
          <StatusIndicator type="loading">
            Loading Route 53 dashboard
          </StatusIndicator>
        </Container>
      ) : dashboardQuery.isError || !counts ? (
        <Alert
          type="error"
          header="Error loading Route 53 dashboard"
          action={
            <Button onClick={() => void dashboardQuery.refetch()}>Retry</Button>
          }
        >
          {dashboardQuery.error instanceof ApiError
            ? dashboardQuery.error.message
            : "Unable to load Route 53 dashboard metrics."}
        </Alert>
      ) : (
        <SpaceBetween size="l">
          <ColumnLayout columns={3}>
            <Container
              header={<Header variant="h2">DNS management</Header>} // UNVERIFIED-UI
            >
              <KeyValuePairs
                columns={2}
                items={[
                  {
                    label: "Hosted zones",
                    value: renderMetricLink(
                      counts.hosted_zones,
                      "/route53/v2/hostedzones",
                      `View ${counts.hosted_zones} hosted zones`,
                    ),
                  },
                  {
                    label: "Total DNS records",
                    value: renderMetricLink(
                      counts.total_records,
                      "/route53/v2/hostedzones",
                      `View hosted zones with ${counts.total_records} total DNS records`,
                    ),
                  },
                  {
                    label: "Traffic policies",
                    value: renderMetricLink(
                      counts.traffic_policies,
                      "/route53/v2/traffic-policies",
                      `View ${counts.traffic_policies} traffic policies`,
                    ),
                  },
                  {
                    label: "CIDR collections",
                    value: renderMetricLink(
                      counts.cidr_collections,
                      "/route53/v2/cidr-collections",
                      `View ${counts.cidr_collections} CIDR collections`,
                    ),
                  },
                ]}
              />
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  actions={
                    <Link
                      href="/route53/v2/health-checks"
                      onFollow={(event) => {
                        event.preventDefault();
                        navigateTo("/route53/v2/health-checks");
                      }}
                    >
                      Manage
                    </Link>
                  }
                >
                  Health checks
                </Header>
              }
            >
              <KeyValuePairs
                columns={2}
                items={[
                  {
                    label: "Total",
                    value: renderMetricLink(
                      counts.health_checks_total,
                      "/route53/v2/health-checks",
                      `View ${counts.health_checks_total} health checks`,
                    ),
                  },
                  {
                    label: "Healthy",
                    value: (
                      <StatusIndicator type="success">
                        {counts.health_checks_healthy}
                      </StatusIndicator>
                    ),
                  },
                  {
                    label: "Unhealthy",
                    value: (
                      <StatusIndicator type="error">
                        {counts.health_checks_unhealthy}
                      </StatusIndicator>
                    ),
                  },
                ]}
              />
            </Container>

            <Container
              header={
                <Header variant="h2">
                  Domains &amp; Resolver &amp; Firewall
                </Header>
              }
            >
              <KeyValuePairs
                columns={2}
                items={[
                  {
                    label: "Registered domains",
                    value: renderMetricLink(
                      counts.registered_domains,
                      "/route53/v2/domains/registered",
                      `View ${counts.registered_domains} registered domains`,
                    ),
                  },
                  {
                    label: "Profiles",
                    value: renderMetricLink(
                      counts.profiles,
                      "/route53/v2/profiles",
                      `View ${counts.profiles} Route 53 profiles`,
                    ),
                  },
                  {
                    label: "Resolver endpoints",
                    value: renderMetricLink(
                      counts.resolver_endpoints,
                      "/route53/v2/resolver/inbound-endpoints",
                      `View ${counts.resolver_endpoints} Resolver endpoints`,
                    ),
                  },
                  {
                    label: "Resolver rules",
                    value: renderMetricLink(
                      counts.resolver_rules,
                      "/route53/v2/resolver/rules",
                      `View ${counts.resolver_rules} Resolver rules`,
                    ),
                  },
                  {
                    label: "DNS Firewall rule groups",
                    value: renderMetricLink(
                      counts.firewall_rule_groups,
                      "/route53/v2/dns-firewall/rule-groups",
                      `View ${counts.firewall_rule_groups} DNS Firewall rule groups`,
                    ),
                  },
                ]}
              />
            </Container>
          </ColumnLayout>

          <ColumnLayout columns={2}>
            <Table
              trackBy="id"
              items={recentZones}
              columnDefinitions={recentZoneColumns}
              ariaLabels={{
                tableLabel: "Recent hosted zones",
              }}
              header={
                <Header
                  variant="h2"
                  counter={`(${recentZones.length})`}
                  actions={
                    <Link
                      href="/route53/v2/hostedzones"
                      onFollow={(event) => {
                        event.preventDefault();
                        navigateTo("/route53/v2/hostedzones");
                      }}
                    >
                      View all
                    </Link>
                  }
                >
                  Recent hosted zones
                </Header>
              }
              empty={
                <Box
                  margin={{ vertical: "xs" }}
                  textAlign="center"
                  color="inherit"
                >
                  <SpaceBetween size="s">
                    <Box variant="strong">No hosted zones</Box>
                    <Box variant="p" color="text-body-secondary">
                      Create a hosted zone to start routing traffic for your
                      domain.
                    </Box>
                    <Button
                      onClick={() =>
                        navigateTo("/route53/v2/hostedzones/create")
                      }
                    >
                      Create hosted zone
                    </Button>
                  </SpaceBetween>
                </Box>
              }
            />

            <Table
              trackBy="id"
              items={healthChecks}
              columnDefinitions={healthCheckColumns}
              ariaLabels={{
                tableLabel: "Health check status",
              }}
              header={
                <Header
                  variant="h2"
                  counter={`(${healthChecks.length})`}
                  actions={
                    <Link
                      href="/route53/v2/health-checks"
                      onFollow={(event) => {
                        event.preventDefault();
                        navigateTo("/route53/v2/health-checks");
                      }}
                    >
                      View all
                    </Link>
                  }
                >
                  Health check status
                </Header>
              }
              empty={
                <Box
                  margin={{ vertical: "xs" }}
                  textAlign="center"
                  color="inherit"
                >
                  <SpaceBetween size="s">
                    <Box variant="strong">No health checks</Box>
                    <Box variant="p" color="text-body-secondary">
                      Create a health check to monitor endpoint availability.
                    </Box>
                    <Button
                      onClick={() => navigateTo("/route53/v2/health-checks")}
                    >
                      Create health check
                    </Button>
                  </SpaceBetween>
                </Box>
              }
            />
          </ColumnLayout>
        </SpaceBetween>
      )}
    </ContentLayout>
  );
}
