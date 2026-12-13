import { apiFetch } from "@/lib/api";

export interface AliasTarget {
  target: string;
  hosted_zone_id: string;
  evaluate_target_health: boolean;
}

export interface RecordSetItem {
  id: string;
  zone_id: string;
  name: string;
  fqdn: string;
  type: string;
  ttl: number | null;
  routing_policy: string;
  set_identifier: string;
  routing_config: Record<string, unknown> | null;
  is_alias: boolean;
  alias: AliasTarget | null;
  health_check_id?: string | null;
  is_system: boolean;
  values: string[];
  created_at: string;
  updated_at: string;
}

export interface AliasOption {
  target: string;
  hosted_zone_id: string;
  service: string;
  label?: string;
  type?: string;
  region?: string | null;
}

export interface ImportSkippedItem {
  name: string;
  type: string;
  reason: string;
}

export interface ImportPreviewResult {
  to_create: number;
  to_update: number;
  skipped: number;
  errors: Array<{ line: number; message: string }>;
  skipped_items?: ImportSkippedItem[];
  applied?: boolean;
}

export interface RecordSetPayload {
  name: string;
  type: string;
  routing_policy?: string;
  set_identifier?: string;
  routing_config?: Record<string, unknown> | null;
  ttl?: number | null;
  values: string[];
  alias?: AliasTarget | null;
  health_check_id?: string | null;
}

export interface RecordSetListResponse {
  items: RecordSetItem[];
  total: number;
  page: number;
  page_size: number;
}

export type RecordSortField = "name" | "type" | "ttl";
export type SortOrder = "asc" | "desc";

export interface ListRecordsParams {
  q?: string;
  type?: string[];
  routing_policy?: string;
  alias?: "yes" | "no";
  sort?: RecordSortField;
  order?: SortOrder;
  page?: number;
  page_size?: number;
}

type RawRecordSetItem = Omit<RecordSetItem, "is_alias"> & {
  is_alias?: boolean;
};

interface RawRecordSetListResponse {
  items: RawRecordSetItem[];
  total: number;
  page: number;
  page_size: number;
}

interface RawAliasOption {
  target: string;
  hosted_zone_id: string;
  service?: string;
  type?: string;
  label?: string;
  region?: string | null;
}

interface RawImportResult {
  to_create: number;
  to_update: number;
  skipped: number | ImportSkippedItem[];
  errors: Array<{ line: number; message: string }>;
  applied?: boolean;
}

function normalizeRecord(raw: RawRecordSetItem): RecordSetItem {
  return {
    ...raw,
    is_alias:
      typeof raw.is_alias === "boolean" ? raw.is_alias : raw.alias !== null,
  };
}

export async function listRecords(
  zoneId: string,
  params: ListRecordsParams = {},
): Promise<RecordSetListResponse> {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.type && params.type.length > 0) {
    for (const t of params.type) {
      if (t) sp.append("type", t);
    }
  }
  if (params.routing_policy) sp.set("routing_policy", params.routing_policy);
  if (params.alias) sp.set("alias", params.alias);
  if (params.sort) sp.set("sort", params.sort);
  if (params.order) sp.set("order", params.order);
  if (params.page !== undefined) sp.set("page", String(params.page));
  if (params.page_size !== undefined) {
    sp.set("page_size", String(params.page_size));
  }

  const qs = sp.toString();
  const res = await apiFetch<RawRecordSetListResponse>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records${qs ? `?${qs}` : ""}`,
  );
  return {
    ...res,
    items: res.items.map(normalizeRecord),
  };
}

export async function getRecord(
  zoneId: string,
  recordId: string,
): Promise<RecordSetItem> {
  const raw = await apiFetch<RawRecordSetItem>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records/${encodeURIComponent(recordId)}`,
  );
  return normalizeRecord(raw);
}

export async function createRecord(
  zoneId: string,
  payload: RecordSetPayload,
): Promise<RecordSetItem> {
  const raw = await apiFetch<RawRecordSetItem>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return normalizeRecord(raw);
}

export async function createRecordsBatch(
  zoneId: string,
  records: RecordSetPayload[],
): Promise<RecordSetItem[]> {
  const rawList = await apiFetch<RawRecordSetItem[]>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records:batch`,
    {
      method: "POST",
      body: JSON.stringify({ records }),
    },
  );
  return rawList.map(normalizeRecord);
}

export async function updateRecord(
  zoneId: string,
  recordId: string,
  payload: RecordSetPayload,
): Promise<RecordSetItem> {
  const raw = await apiFetch<RawRecordSetItem>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records/${encodeURIComponent(recordId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
  return normalizeRecord(raw);
}

export async function deleteRecord(
  zoneId: string,
  recordId: string,
): Promise<void> {
  return apiFetch<void>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records/${encodeURIComponent(recordId)}`,
    {
      method: "DELETE",
    },
  );
}

export async function batchDeleteRecords(
  zoneId: string,
  ids: string[],
): Promise<void> {
  return apiFetch<void>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records:batch-delete`,
    {
      method: "POST",
      body: JSON.stringify({ ids }),
    },
  );
}

export async function importZoneFile(
  zoneId: string,
  content: string,
  mode: "skip" | "overwrite",
  dryRun: boolean,
): Promise<ImportPreviewResult> {
  const sp = new URLSearchParams({
    mode,
    dry_run: String(dryRun),
  });
  const raw = await apiFetch<RawImportResult>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/import?${sp.toString()}`,
    {
      method: "POST",
      body: JSON.stringify({ content }),
    },
  );
  const skippedCount =
    typeof raw.skipped === "number"
      ? raw.skipped
      : Array.isArray(raw.skipped)
        ? raw.skipped.length
        : 0;
  return {
    to_create: raw.to_create,
    to_update: raw.to_update,
    skipped: skippedCount,
    errors: raw.errors ?? [],
    skipped_items: Array.isArray(raw.skipped) ? raw.skipped : undefined,
    applied: raw.applied,
  };
}

export function getExportUrl(zoneId: string, format: "bind" | "json"): string {
  return `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/export?format=${encodeURIComponent(format)}`;
}

export async function listAliasTargets(type?: string): Promise<AliasOption[]> {
  const qs = type ? `?type=${encodeURIComponent(type)}` : "";
  const rawList = await apiFetch<RawAliasOption[]>(
    `/api/v1/meta/alias-targets${qs}`,
  );
  return rawList.map((item) => ({
    target: item.target,
    hosted_zone_id: item.hosted_zone_id,
    service: item.service ?? item.type ?? "",
    label: item.label,
    type: item.type,
    region: item.region,
  }));
}
