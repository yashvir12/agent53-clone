import { apiFetch } from "@/lib/api";
import type {
  HostedZoneCreateRequest,
  HostedZoneDetail,
  HostedZoneListResponse,
  HostedZonePatchRequest,
  ListHostedZonesParams,
  TagItem,
  VpcOption,
} from "@/types/route53";

export type {
  HostedZoneCreateRequest,
  HostedZoneDetail,
  HostedZoneListResponse,
  HostedZonePatchRequest,
  HostedZoneSummary,
  ListHostedZonesParams,
  SortOrder,
  TagItem,
  VpcInput,
  VpcOption,
  ZoneSortField,
} from "@/types/route53";

export async function listHostedZones(
  params: ListHostedZonesParams = {},
): Promise<HostedZoneListResponse> {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.type) sp.set("type", params.type);
  if (params.name) sp.set("name", params.name);
  if (params.sort) sp.set("sort", params.sort);
  if (params.order) sp.set("order", params.order);
  if (params.page !== undefined) sp.set("page", String(params.page));
  if (params.page_size !== undefined) {
    sp.set("page_size", String(params.page_size));
  }

  const qs = sp.toString();
  return apiFetch<HostedZoneListResponse>(
    `/api/v1/hostedzones${qs ? `?${qs}` : ""}`,
  );
}

export async function getHostedZone(zid: string): Promise<HostedZoneDetail> {
  return apiFetch<HostedZoneDetail>(
    `/api/v1/hostedzones/${encodeURIComponent(zid)}`,
  );
}

export async function createHostedZone(
  body: HostedZoneCreateRequest,
): Promise<HostedZoneDetail> {
  return apiFetch<HostedZoneDetail>("/api/v1/hostedzones", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function patchHostedZone(
  zid: string,
  body: HostedZonePatchRequest,
): Promise<HostedZoneDetail> {
  return apiFetch<HostedZoneDetail>(
    `/api/v1/hostedzones/${encodeURIComponent(zid)}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
}

export async function deleteHostedZone(zid: string): Promise<void> {
  return apiFetch<void>(`/api/v1/hostedzones/${encodeURIComponent(zid)}`, {
    method: "DELETE",
  });
}

export async function putHostedZoneTags(
  zid: string,
  tags: TagItem[],
): Promise<TagItem[]> {
  return apiFetch<TagItem[]>(
    `/api/v1/hostedzones/${encodeURIComponent(zid)}/tags`,
    {
      method: "PUT",
      body: JSON.stringify(tags),
    },
  );
}

export async function listVpcs(): Promise<VpcOption[]> {
  return apiFetch<VpcOption[]>("/api/v1/meta/vpcs");
}
