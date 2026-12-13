import { apiFetch } from "@/lib/api";
import type { components } from "@/types/api";

export type HealthCheckOut = components["schemas"]["HealthCheckOut"];
export type HealthCheckCreate = components["schemas"]["HealthCheckCreate"];
export type HealthCheckPatch = components["schemas"]["HealthCheckPatch"];

export type Route53ProfileOut = components["schemas"]["Route53ProfileOut"];
export type Route53ProfileCreate = components["schemas"]["Route53ProfileCreate"];

export type CidrLocation = components["schemas"]["CidrLocation"];
export type CidrCollectionOut = components["schemas"]["CidrCollectionOut"];
export type CidrCollectionCreate = components["schemas"]["CidrCollectionCreate"];

export type TrafficPolicyOut = components["schemas"]["TrafficPolicyOut"];
export type TrafficPolicyCreate = components["schemas"]["TrafficPolicyCreate"];

export type TrafficPolicyInstanceOut =
  components["schemas"]["TrafficPolicyInstanceOut"];
export type TrafficPolicyInstanceCreate =
  components["schemas"]["TrafficPolicyInstanceCreate"];

export type RegisteredDomainOut = components["schemas"]["RegisteredDomainOut"];
export type RegisteredDomainCreate =
  components["schemas"]["RegisteredDomainCreate"];
export type RegisteredDomainPatch =
  components["schemas"]["RegisteredDomainPatch"];
export type DomainRequestOut = components["schemas"]["DomainRequestOut"];

export type ResolverVpcOut = components["schemas"]["ResolverVpcOut"];
export type ResolverIpAddress = components["schemas"]["ResolverIpAddress"];
export type ResolverEndpointOut = components["schemas"]["ResolverEndpointOut"];
export type ResolverEndpointCreate =
  components["schemas"]["ResolverEndpointCreate"];
export type ResolverTargetIp = components["schemas"]["ResolverTargetIp"];
export type ResolverRuleOut = components["schemas"]["ResolverRuleOut"];
export type ResolverRuleCreate = components["schemas"]["ResolverRuleCreate"];
export type ResolverQueryLogOut = components["schemas"]["ResolverQueryLogOut"];
export type ResolverQueryLogCreate =
  components["schemas"]["ResolverQueryLogCreate"];

export type FirewallDomainListOut =
  components["schemas"]["FirewallDomainListOut"];
export type FirewallDomainListCreate =
  components["schemas"]["FirewallDomainListCreate"];
export type FirewallDomainListUpdate =
  components["schemas"]["FirewallDomainListUpdate"];
export type FirewallRuleItem = components["schemas"]["FirewallRuleItem"];
export type FirewallRuleGroupOut =
  components["schemas"]["FirewallRuleGroupOut"];
export type FirewallRuleGroupCreate =
  components["schemas"]["FirewallRuleGroupCreate"];

export type ZoneDnssecOut = components["schemas"]["ZoneDnssecOut"];
export type ZoneDnssecUpdate = components["schemas"]["ZoneDnssecUpdate"];
export type DashboardResponse = components["schemas"]["DashboardResponse"];

// Dashboard
export function getDashboard(): Promise<DashboardResponse> {
  return apiFetch<DashboardResponse>("/api/v1/dashboard");
}

// Health Checks
export function listHealthChecks(): Promise<HealthCheckOut[]> {
  return apiFetch<HealthCheckOut[]>("/api/v1/health-checks");
}

export function createHealthCheck(
  payload: HealthCheckCreate,
): Promise<HealthCheckOut> {
  return apiFetch<HealthCheckOut>("/api/v1/health-checks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function patchHealthCheck(
  id: string,
  payload: HealthCheckPatch,
): Promise<HealthCheckOut> {
  return apiFetch<HealthCheckOut>(
    `/api/v1/health-checks/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteHealthCheck(id: string): Promise<void> {
  return apiFetch<void>(`/api/v1/health-checks/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// Profiles
export function listProfiles(): Promise<Route53ProfileOut[]> {
  return apiFetch<Route53ProfileOut[]>("/api/v1/profiles");
}

export function createProfile(
  payload: Route53ProfileCreate,
): Promise<Route53ProfileOut> {
  return apiFetch<Route53ProfileOut>("/api/v1/profiles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteProfile(id: string): Promise<void> {
  return apiFetch<void>(`/api/v1/profiles/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// CIDR Collections
export function listCidrCollections(): Promise<CidrCollectionOut[]> {
  return apiFetch<CidrCollectionOut[]>("/api/v1/cidr-collections");
}

export function createCidrCollection(
  payload: CidrCollectionCreate,
): Promise<CidrCollectionOut> {
  return apiFetch<CidrCollectionOut>("/api/v1/cidr-collections", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteCidrCollection(id: string): Promise<void> {
  return apiFetch<void>(`/api/v1/cidr-collections/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// Traffic Policies & Policy Records
export function listTrafficPolicies(): Promise<TrafficPolicyOut[]> {
  return apiFetch<TrafficPolicyOut[]>("/api/v1/traffic-policies");
}

export function createTrafficPolicy(
  payload: TrafficPolicyCreate,
): Promise<TrafficPolicyOut> {
  return apiFetch<TrafficPolicyOut>("/api/v1/traffic-policies", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteTrafficPolicy(id: string): Promise<void> {
  return apiFetch<void>(`/api/v1/traffic-policies/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function listPolicyRecords(): Promise<TrafficPolicyInstanceOut[]> {
  return apiFetch<TrafficPolicyInstanceOut[]>("/api/v1/policy-records");
}

export function createPolicyRecord(
  payload: TrafficPolicyInstanceCreate,
): Promise<TrafficPolicyInstanceOut> {
  return apiFetch<TrafficPolicyInstanceOut>("/api/v1/policy-records", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deletePolicyRecord(id: string): Promise<void> {
  return apiFetch<void>(`/api/v1/policy-records/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// Domains
export function listRegisteredDomains(): Promise<RegisteredDomainOut[]> {
  return apiFetch<RegisteredDomainOut[]>("/api/v1/domains/registered");
}

export function registerDomain(
  payload: RegisteredDomainCreate,
): Promise<RegisteredDomainOut> {
  return apiFetch<RegisteredDomainOut>("/api/v1/domains/registered", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function patchRegisteredDomain(
  id: string,
  payload: RegisteredDomainPatch,
): Promise<RegisteredDomainOut> {
  return apiFetch<RegisteredDomainOut>(
    `/api/v1/domains/registered/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function listDomainRequests(): Promise<DomainRequestOut[]> {
  return apiFetch<DomainRequestOut[]>("/api/v1/domains/requests");
}

// Resolver
export function listResolverVpcs(): Promise<ResolverVpcOut[]> {
  return apiFetch<ResolverVpcOut[]>("/api/v1/resolver/vpcs");
}

export function listResolverEndpoints(
  direction?: "INBOUND" | "OUTBOUND",
): Promise<ResolverEndpointOut[]> {
  const qs = direction ? `?direction=${encodeURIComponent(direction)}` : "";
  return apiFetch<ResolverEndpointOut[]>(`/api/v1/resolver/endpoints${qs}`);
}

export function createResolverEndpoint(
  payload: ResolverEndpointCreate,
): Promise<ResolverEndpointOut> {
  return apiFetch<ResolverEndpointOut>("/api/v1/resolver/endpoints", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteResolverEndpoint(id: string): Promise<void> {
  return apiFetch<void>(
    `/api/v1/resolver/endpoints/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function listResolverRules(): Promise<ResolverRuleOut[]> {
  return apiFetch<ResolverRuleOut[]>("/api/v1/resolver/rules");
}

export function createResolverRule(
  payload: ResolverRuleCreate,
): Promise<ResolverRuleOut> {
  return apiFetch<ResolverRuleOut>("/api/v1/resolver/rules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteResolverRule(id: string): Promise<void> {
  return apiFetch<void>(`/api/v1/resolver/rules/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function listResolverQueryLogs(): Promise<ResolverQueryLogOut[]> {
  return apiFetch<ResolverQueryLogOut[]>("/api/v1/resolver/query-logging");
}

export function createResolverQueryLog(
  payload: ResolverQueryLogCreate,
): Promise<ResolverQueryLogOut> {
  return apiFetch<ResolverQueryLogOut>("/api/v1/resolver/query-logging", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteResolverQueryLog(id: string): Promise<void> {
  return apiFetch<void>(
    `/api/v1/resolver/query-logging/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

// DNS Firewall
export function listFirewallDomainLists(): Promise<FirewallDomainListOut[]> {
  return apiFetch<FirewallDomainListOut[]>("/api/v1/dns-firewall/domain-lists");
}

export function createFirewallDomainList(
  payload: FirewallDomainListCreate,
): Promise<FirewallDomainListOut> {
  return apiFetch<FirewallDomainListOut>("/api/v1/dns-firewall/domain-lists", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateFirewallDomainList(
  id: string,
  payload: FirewallDomainListUpdate,
): Promise<FirewallDomainListOut> {
  return apiFetch<FirewallDomainListOut>(
    `/api/v1/dns-firewall/domain-lists/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteFirewallDomainList(id: string): Promise<void> {
  return apiFetch<void>(
    `/api/v1/dns-firewall/domain-lists/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function listFirewallRuleGroups(): Promise<FirewallRuleGroupOut[]> {
  return apiFetch<FirewallRuleGroupOut[]>("/api/v1/dns-firewall/rule-groups");
}

export function createFirewallRuleGroup(
  payload: FirewallRuleGroupCreate,
): Promise<FirewallRuleGroupOut> {
  return apiFetch<FirewallRuleGroupOut>("/api/v1/dns-firewall/rule-groups", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteFirewallRuleGroup(id: string): Promise<void> {
  return apiFetch<void>(
    `/api/v1/dns-firewall/rule-groups/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

// Zone DNSSEC
export function getZoneDnssec(zoneId: string): Promise<ZoneDnssecOut> {
  return apiFetch<ZoneDnssecOut>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/dnssec`,
  );
}

export function updateZoneDnssec(
  zoneId: string,
  payload: ZoneDnssecUpdate,
): Promise<ZoneDnssecOut> {
  return apiFetch<ZoneDnssecOut>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/dnssec`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}
