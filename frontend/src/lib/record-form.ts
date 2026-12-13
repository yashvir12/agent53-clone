import { ApiError, apiFetch } from "@/lib/api";

export type CreatableRecordType =
  | "A"
  | "AAAA"
  | "CNAME"
  | "TXT"
  | "MX"
  | "NS"
  | "PTR"
  | "SRV"
  | "CAA"
  | "SPF"
  | "NAPTR";

export type RecordType = CreatableRecordType | "SOA";

export type RoutingPolicy =
  | "simple"
  | "weighted"
  | "latency"
  | "failover"
  | "geolocation"
  | "multivalue";

export type FailoverRole = "PRIMARY" | "SECONDARY";

export type GeoLocationType = "default" | "continent" | "country";

export type ImportMode = "skip" | "overwrite";

export interface AliasPayload {
  target: string;
  hosted_zone_id: string;
  evaluate_target_health: boolean;
}

export interface RecordSetPayload {
  name: string;
  type: RecordType;
  routing_policy: RoutingPolicy;
  set_identifier: string;
  routing_config: Record<string, unknown> | null;
  ttl: number | null;
  values: string[];
  alias: AliasPayload | null;
}

export interface RecordSetItem {
  id: string;
  zone_id: string;
  name: string;
  fqdn: string;
  type: RecordType;
  routing_policy: RoutingPolicy;
  set_identifier: string;
  routing_config: Record<string, unknown> | null;
  ttl: number | null;
  values: string[];
  alias: AliasPayload | null;
  health_check_id?: string | null;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface HostedZoneBasic {
  id: string;
  name: string;
  is_private: boolean;
  comment: string;
  created_by: string;
  record_count: number;
  created_at: string;
  updated_at: string;
}

export interface AliasTargetMetaItem {
  type: string;
  label: string;
  target: string;
  hosted_zone_id: string;
  region?: string | null;
}

export interface BindImportErrorItem {
  line: number;
  message: string;
}

export interface BindImportSkippedItem {
  name: string;
  type: string;
  reason: string;
}

export interface BindImportResult {
  to_create: number;
  to_update: number;
  skipped: BindImportSkippedItem[];
  errors: BindImportErrorItem[];
  applied: boolean;
}

export interface RecordFormState {
  name: string;
  type: RecordType;
  is_alias: boolean;
  valuesText: string;
  ttl: string;
  alias_target: string;
  alias_hosted_zone_id: string;
  evaluate_target_health: boolean;
  routing_policy: RoutingPolicy;
  set_identifier: string;
  weight: string;
  latency_region: string;
  failover: FailoverRole;
  geo_location_type: GeoLocationType;
  geo_continent: string;
  geo_country: string;
  geo_subdivision: string;
}

export interface RecordFieldErrors {
  name?: string;
  type?: string;
  valuesText?: string;
  ttl?: string;
  alias_target?: string;
  alias_hosted_zone_id?: string;
  routing_policy?: string;
  set_identifier?: string;
  weight?: string;
  latency_region?: string;
  failover?: string;
  routing_config?: string;
  general?: string;
}

export interface MappedRecordErrors {
  byIndex: Record<number, RecordFieldErrors>;
  single: RecordFieldErrors;
  formError?: string;
}

export interface SelectOptionItem {
  value: string;
  label: string;
  description?: string;
}

export const MAX_BATCH_RECORDS = 10; // UNVERIFIED-UI
export const DEFAULT_TTL = "300";
export const DEFAULT_ALIAS_HOSTED_ZONE_ID = "Z2FDTNDATAQYW2";

export const RECORD_TYPES: readonly CreatableRecordType[] = [
  "A",
  "AAAA",
  "CNAME",
  "TXT",
  "MX",
  "NS",
  "PTR",
  "SRV",
  "CAA",
  "SPF",
  "NAPTR",
];

export const ALIAS_CAPABLE_TYPES: ReadonlySet<RecordType> = new Set<RecordType>([
  "A",
  "AAAA",
  "CNAME",
]);

export const ROUTING_POLICIES: readonly RoutingPolicy[] = [
  "simple",
  "weighted",
  "latency",
  "failover",
  "geolocation",
  "multivalue",
];

// UNVERIFIED-UI: Route 53 record type select options with descriptions
export const RECORD_TYPE_OPTIONS: readonly SelectOptionItem[] = [
  {
    value: "A",
    label: "A – Routes traffic to an IPv4 address and some AWS resources",
  },
  {
    value: "AAAA",
    label: "AAAA – Routes traffic to an IPv6 address and some AWS resources",
  },
  {
    value: "CNAME",
    label:
      "CNAME – Routes traffic to another domain name and to some AWS resources",
  },
  {
    value: "MX",
    label: "MX – Specifies mail servers",
  },
  {
    value: "TXT",
    label:
      "TXT – Used to verify email senders and for application-specific values",
  },
  {
    value: "PTR",
    label: "PTR – Maps an IP address to a domain name",
  },
  {
    value: "SRV",
    label: "SRV – Specifies locations of services",
  },
  {
    value: "SPF",
    label: "SPF – Sender Policy Framework (discouraged; use TXT)",
  },
  {
    value: "NAPTR",
    label: "NAPTR – Name Authority Pointer for regular-expression rewriting",
  },
  {
    value: "CAA",
    label:
      "CAA – Restricts which certificate authorities can issue certificates",
  },
  {
    value: "NS",
    label: "NS – Name servers for the domain or subdomain",
  },
];

export const SOA_RECORD_TYPE_OPTION: SelectOptionItem = {
  value: "SOA",
  label: "SOA – Start of authority (system managed)", // UNVERIFIED-UI
};

export const RECORD_TYPE_PLACEHOLDERS: Readonly<Record<RecordType, string>> = {
  A: "192.0.2.235",
  AAAA: "2001:db8::1",
  CNAME: "www.example.com",
  TXT: '"v=spf1 include:_spf.example.com ~all"',
  MX: "10 mail.example.com",
  NS: "ns-1.awsdns-01.org",
  PTR: "host.example.com",
  SRV: "10 5 80 target.example.com",
  CAA: '0 issue "letsencrypt.org"',
  SPF: '"v=spf1 include:_spf.example.com ~all"',
  NAPTR: '100 10 "u" "E2U+sip" "!^.*$!sip:info@example.com!" .',
  SOA: "ns-1.awsdns-01.org. awsdns-hostmaster.amazon.com. 1 7200 900 1209600 86400",
};

export const RECORD_TYPE_HINTS: Readonly<Record<RecordType, string>> = {
  A: "Enter an IPv4 address (e.g. 192.0.2.235). Enter multiple values on separate lines.",
  AAAA: "Enter an IPv6 address (e.g. 2001:db8::1). Enter multiple values on separate lines.",
  CNAME:
    "Enter a target domain name (e.g. www.example.com). CNAME records allow a single value and cannot be created at the zone apex.",
  TXT: 'Enter text values (e.g. "v=spf1 include:_spf.example.com ~all"). Enter multiple values on separate lines.',
  MX: "Enter priority and mail server hostname (e.g. 10 mail.example.com). Enter multiple values on separate lines.",
  NS: "Enter a name server hostname (e.g. ns-1.awsdns-01.org). Enter multiple values on separate lines.",
  PTR: "Enter a hostname (e.g. host.example.com). Enter multiple values on separate lines.",
  SRV: "Enter priority, weight, port, and target (e.g. 10 5 80 target.example.com). Enter multiple values on separate lines.",
  CAA: 'Enter flags, tag, and quoted value (e.g. 0 issue "letsencrypt.org"). Enter multiple values on separate lines.',
  SPF: "SPF records are discouraged; use TXT instead. Enter multiple values on separate lines.",
  NAPTR:
    'Enter order, preference, "flags", "service", "regexp", and replacement. Enter multiple values on separate lines.',
  SOA: "Enter primary name server, hostmaster email, serial, refresh, retry, expire, and minimum TTL.",
};

// UNVERIFIED-UI: Route 53 routing policy labels and descriptions
export const ROUTING_POLICY_OPTIONS: readonly SelectOptionItem[] = [
  {
    value: "simple",
    label: "Simple routing",
    description:
      "Use for a single resource that performs a given function for your domain.",
  },
  {
    value: "weighted",
    label: "Weighted",
    description:
      "Use to route traffic to multiple resources in proportions that you specify.",
  },
  {
    value: "latency",
    label: "Latency",
    description:
      "Use when you have resources in multiple AWS Regions and want to route traffic to the region with the lowest latency.",
  },
  {
    value: "failover",
    label: "Failover",
    description:
      "Use when you want to configure active-passive failover.",
  },
  {
    value: "geolocation",
    label: "Geolocation",
    description:
      "Use when you want to route traffic based on the geographic location of your users.",
  },
  {
    value: "multivalue",
    label: "Multivalue answer",
    description:
      "Use when you want Route 53 to respond to DNS queries with up to eight healthy records selected at random.",
  },
];

export const TTL_PRESETS: ReadonlyArray<{ label: string; seconds: string }> = [
  { label: "1m", seconds: "60" },
  { label: "1h", seconds: "3600" },
  { label: "1d", seconds: "86400" },
];

export const LATENCY_REGIONS: readonly SelectOptionItem[] = [
  { value: "us-east-1", label: "US East (N. Virginia) (us-east-1)" },
  { value: "us-east-2", label: "US East (Ohio) (us-east-2)" },
  { value: "us-west-1", label: "US West (N. California) (us-west-1)" },
  { value: "us-west-2", label: "US West (Oregon) (us-west-2)" },
  { value: "ca-central-1", label: "Canada (Central) (ca-central-1)" },
  { value: "eu-west-1", label: "Europe (Ireland) (eu-west-1)" },
  { value: "eu-west-2", label: "Europe (London) (eu-west-2)" },
  { value: "eu-west-3", label: "Europe (Paris) (eu-west-3)" },
  { value: "eu-central-1", label: "Europe (Frankfurt) (eu-central-1)" },
  { value: "eu-north-1", label: "Europe (Stockholm) (eu-north-1)" },
  { value: "ap-south-1", label: "Asia Pacific (Mumbai) (ap-south-1)" },
  { value: "ap-southeast-1", label: "Asia Pacific (Singapore) (ap-southeast-1)" },
  { value: "ap-southeast-2", label: "Asia Pacific (Sydney) (ap-southeast-2)" },
  { value: "ap-northeast-1", label: "Asia Pacific (Tokyo) (ap-northeast-1)" },
  { value: "ap-northeast-2", label: "Asia Pacific (Seoul) (ap-northeast-2)" },
  { value: "sa-east-1", label: "South America (São Paulo) (sa-east-1)" },
];

export const FAILOVER_OPTIONS: readonly SelectOptionItem[] = [
  { value: "PRIMARY", label: "Primary" },
  { value: "SECONDARY", label: "Secondary" },
];

export const GEO_LOCATION_TYPE_OPTIONS: readonly SelectOptionItem[] = [
  { value: "default", label: "Default (*)" },
  { value: "continent", label: "Continent" },
  { value: "country", label: "Country" },
];

export const CONTINENT_OPTIONS: readonly SelectOptionItem[] = [
  { value: "AF", label: "Africa (AF)" },
  { value: "AN", label: "Antarctica (AN)" },
  { value: "AS", label: "Asia (AS)" },
  { value: "EU", label: "Europe (EU)" },
  { value: "NA", label: "North America (NA)" },
  { value: "OC", label: "Oceania (OC)" },
  { value: "SA", label: "South America (SA)" },
];

export const COUNTRY_OPTIONS: readonly SelectOptionItem[] = [
  { value: "US", label: "United States (US)" },
  { value: "CA", label: "Canada (CA)" },
  { value: "GB", label: "United Kingdom (GB)" },
  { value: "DE", label: "Germany (DE)" },
  { value: "FR", label: "France (FR)" },
  { value: "IE", label: "Ireland (IE)" },
  { value: "NL", label: "Netherlands (NL)" },
  { value: "SE", label: "Sweden (SE)" },
  { value: "JP", label: "Japan (JP)" },
  { value: "SG", label: "Singapore (SG)" },
  { value: "AU", label: "Australia (AU)" },
  { value: "IN", label: "India (IN)" },
  { value: "BR", label: "Brazil (BR)" },
  { value: "KR", label: "South Korea (KR)" },
];

export const ALIAS_SERVICE_FILTER_OPTIONS: readonly SelectOptionItem[] = [
  { value: "all", label: "All supported AWS resource types" },
  { value: "cloudfront", label: "Alias to CloudFront distribution" },
  { value: "elb", label: "Alias to Application and Classic Load Balancer" },
  { value: "s3", label: "Alias to S3 website endpoint" },
  { value: "apigateway", label: "Alias to API Gateway API" },
];

export function formatZoneNameDisplay(zoneName: string): string {
  return zoneName.trim().replace(/\.+$/, "");
}

export function isAliasCapableType(type: RecordType): boolean {
  return ALIAS_CAPABLE_TYPES.has(type);
}

export function createEmptyRecordFormState(
  overrides: Partial<RecordFormState> = {},
): RecordFormState {
  return {
    name: "",
    type: "A",
    is_alias: false,
    valuesText: "",
    ttl: DEFAULT_TTL,
    alias_target: "",
    alias_hosted_zone_id: DEFAULT_ALIAS_HOSTED_ZONE_ID,
    evaluate_target_health: false,
    routing_policy: "simple",
    set_identifier: "",
    weight: "",
    latency_region: "us-east-1",
    failover: "PRIMARY",
    geo_location_type: "default",
    geo_continent: "",
    geo_country: "",
    geo_subdivision: "",
    ...overrides,
  };
}

export function recordItemToFormState(item: RecordSetItem): RecordFormState {
  const cfg = item.routing_config ?? {};
  const isAlias = item.alias !== null;

  let weight = "";
  if (
    item.routing_policy === "weighted" &&
    typeof cfg.weight === "number" &&
    !Number.isNaN(cfg.weight)
  ) {
    weight = String(cfg.weight);
  }

  let latencyRegion = "us-east-1";
  if (item.routing_policy === "latency" && typeof cfg.region === "string") {
    latencyRegion = cfg.region;
  }

  let failover: FailoverRole = "PRIMARY";
  if (
    item.routing_policy === "failover" &&
    (cfg.failover === "PRIMARY" || cfg.failover === "SECONDARY")
  ) {
    failover = cfg.failover;
  }

  let geoLocationType: GeoLocationType = "default";
  let geoContinent = "";
  let geoCountry = "";
  let geoSubdivision = "";

  if (item.routing_policy === "geolocation") {
    const rawCountry =
      typeof cfg.country === "string" ? cfg.country.trim() : "";
    const rawContinent =
      typeof cfg.continent === "string" ? cfg.continent.trim() : "";
    const rawSubdivision =
      typeof cfg.subdivision === "string" ? cfg.subdivision.trim() : "";

    if (rawCountry === "*" && !rawContinent && !rawSubdivision) {
      geoLocationType = "default";
      geoCountry = "*";
    } else if (rawCountry) {
      geoLocationType = "country";
      geoCountry = rawCountry;
      geoSubdivision = rawSubdivision;
      geoContinent = rawContinent;
    } else if (rawContinent) {
      geoLocationType = "continent";
      geoContinent = rawContinent;
    } else if (rawSubdivision) {
      geoLocationType = "country";
      geoSubdivision = rawSubdivision;
    }
  }

  return {
    name: item.name,
    type: item.type,
    is_alias: isAlias,
    valuesText: isAlias ? "" : item.values.join("\n"),
    ttl: isAlias
      ? DEFAULT_TTL
      : item.ttl !== null && item.ttl !== undefined
        ? String(item.ttl)
        : DEFAULT_TTL,
    alias_target: item.alias?.target ?? "",
    alias_hosted_zone_id:
      item.alias?.hosted_zone_id || DEFAULT_ALIAS_HOSTED_ZONE_ID,
    evaluate_target_health: item.alias?.evaluate_target_health ?? false,
    routing_policy: item.routing_policy,
    set_identifier: item.set_identifier ?? "",
    weight,
    latency_region: latencyRegion,
    failover,
    geo_location_type: geoLocationType,
    geo_continent: geoContinent,
    geo_country: geoCountry,
    geo_subdivision: geoSubdivision,
  };
}

function buildRoutingConfig(
  state: RecordFormState,
): Record<string, unknown> | null {
  switch (state.routing_policy) {
    case "simple":
    case "multivalue":
      return null;
    case "weighted": {
      const trimmed = state.weight.trim();
      if (!trimmed) {
        return { weight: null };
      }
      const parsed = Number(trimmed);
      return { weight: Number.isNaN(parsed) ? null : parsed };
    }
    case "latency":
      return { region: state.latency_region.trim() };
    case "failover":
      return { failover: state.failover };
    case "geolocation": {
      const continent = state.geo_continent.trim();
      const country = state.geo_country.trim();
      const subdivision = state.geo_subdivision.trim();

      if (!continent && !country && !subdivision) {
        return state.geo_location_type === "default" ? { country: "*" } : {};
      }

      const geo: Record<string, string> = {};
      if (continent) geo.continent = continent;
      if (country) geo.country = country;
      if (subdivision) geo.subdivision = subdivision;
      return geo;
    }
  }
}

export function formStateToPayload(state: RecordFormState): RecordSetPayload {
  const normalizedName = state.name.trim();
  const isAlias = state.is_alias && isAliasCapableType(state.type);
  const setIdentifier =
    state.routing_policy === "simple" ? "" : state.set_identifier.trim();
  const routingConfig = buildRoutingConfig(state);

  if (isAlias) {
    return {
      name: normalizedName,
      type: state.type,
      routing_policy: state.routing_policy,
      set_identifier: setIdentifier,
      routing_config: routingConfig,
      ttl: null,
      values: [],
      alias: {
        target: state.alias_target.trim(),
        hosted_zone_id:
          state.alias_hosted_zone_id.trim() || DEFAULT_ALIAS_HOSTED_ZONE_ID,
        evaluate_target_health: state.evaluate_target_health,
      },
    };
  }

  const values = state.valuesText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const trimmedTtl = state.ttl.trim();
  const parsedTtl = trimmedTtl === "" ? null : Number(trimmedTtl);
  const ttl = parsedTtl !== null && Number.isNaN(parsedTtl) ? null : parsedTtl;

  return {
    name: normalizedName,
    type: state.type,
    routing_policy: state.routing_policy,
    set_identifier: setIdentifier,
    routing_config: routingConfig,
    ttl,
    values,
    alias: null,
  };
}

function mapSubFieldToErrorKey(rawField: string): keyof RecordFieldErrors {
  const normalized = rawField.trim().toLowerCase();
  if (normalized === "name") return "name";
  if (normalized === "type") return "type";
  if (
    normalized === "value" ||
    normalized === "values" ||
    normalized.startsWith("values[")
  ) {
    return "valuesText";
  }
  if (normalized === "ttl") return "ttl";
  if (normalized === "alias" || normalized === "alias.target") {
    return "alias_target";
  }
  if (normalized === "alias.hosted_zone_id") {
    return "alias_hosted_zone_id";
  }
  if (normalized === "routing_policy") return "routing_policy";
  if (normalized === "set_identifier") return "set_identifier";
  if (normalized === "routing_config.weight") return "weight";
  if (normalized === "routing_config.region") return "latency_region";
  if (normalized === "routing_config.failover") return "failover";
  if (
    normalized === "routing_config" ||
    normalized.startsWith("routing_config.")
  ) {
    return "routing_config";
  }
  return "general";
}

function assignFieldError(
  target: RecordFieldErrors,
  key: keyof RecordFieldErrors,
  message: string,
): void {
  const existing = target[key];
  target[key] = existing ? `${existing} ${message}` : message;
}

export function mapRecordServerErrors(err: unknown): MappedRecordErrors {
  if (!(err instanceof ApiError)) {
    return {
      byIndex: {},
      single: {},
      formError:
        err instanceof Error ? err.message : "An unexpected error occurred.",
    };
  }

  const byIndex: Record<number, RecordFieldErrors> = {};
  const single: RecordFieldErrors = {};

  for (const item of err.fields ?? []) {
    const cleanField = item.field.replace(/^body\./, "");
    const batchMatch = /^records\[(\d+)\]\.(.+)$/.exec(cleanField);

    if (batchMatch) {
      const idx = Number(batchMatch[1]);
      const subField = batchMatch[2];
      const key = mapSubFieldToErrorKey(subField);
      if (!byIndex[idx]) {
        byIndex[idx] = {};
      }
      assignFieldError(byIndex[idx], key, item.message);
    } else {
      const key = mapSubFieldToErrorKey(cleanField);
      assignFieldError(single, key, item.message);
    }
  }

  return {
    byIndex,
    single,
    formError: err.message,
  };
}

export function clearChangedFieldErrors(
  prev: RecordFormState,
  next: RecordFormState,
  errors?: RecordFieldErrors,
): RecordFieldErrors {
  if (!errors) return {};
  const updated: RecordFieldErrors = { ...errors };
  if (prev.name !== next.name) delete updated.name;
  if (prev.type !== next.type) {
    delete updated.type;
    delete updated.valuesText;
    delete updated.alias_target;
  }
  if (prev.is_alias !== next.is_alias) {
    delete updated.valuesText;
    delete updated.ttl;
    delete updated.alias_target;
  }
  if (prev.valuesText !== next.valuesText) delete updated.valuesText;
  if (prev.ttl !== next.ttl) delete updated.ttl;
  if (prev.alias_target !== next.alias_target) delete updated.alias_target;
  if (prev.alias_hosted_zone_id !== next.alias_hosted_zone_id) {
    delete updated.alias_hosted_zone_id;
  }
  if (prev.routing_policy !== next.routing_policy) {
    delete updated.routing_policy;
    delete updated.set_identifier;
    delete updated.weight;
    delete updated.latency_region;
    delete updated.failover;
    delete updated.routing_config;
  }
  if (prev.set_identifier !== next.set_identifier) delete updated.set_identifier;
  if (prev.weight !== next.weight) delete updated.weight;
  if (prev.latency_region !== next.latency_region) delete updated.latency_region;
  if (prev.failover !== next.failover) delete updated.failover;
  if (
    prev.geo_location_type !== next.geo_location_type ||
    prev.geo_continent !== next.geo_continent ||
    prev.geo_country !== next.geo_country ||
    prev.geo_subdivision !== next.geo_subdivision
  ) {
    delete updated.routing_config;
  }
  delete updated.general;
  return updated;
}

export function validateDraftRecordClient(
  state: RecordFormState,
): RecordFieldErrors {
  const errors: RecordFieldErrors = {};

  if (state.type === "CNAME" && !state.name.trim()) {
    errors.name = "CNAME records cannot be created at the zone apex.";
  }

  const isAlias = state.is_alias && isAliasCapableType(state.type);
  if (isAlias) {
    if (!state.alias_target.trim()) {
      errors.alias_target = "Alias target is required.";
    }
  } else {
    const lines = state.valuesText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) {
      errors.valuesText = "At least one value is required.";
    } else if (state.type === "CNAME" && lines.length > 1) {
      errors.valuesText = "CNAME records must have exactly one value.";
    }

    const ttlTrimmed = state.ttl.trim();
    if (!ttlTrimmed || !/^\d+$/.test(ttlTrimmed)) {
      errors.ttl = "TTL must be a non-negative integer.";
    } else {
      const ttlNum = Number(ttlTrimmed);
      if (ttlNum < 0 || ttlNum > 2_147_483_647) {
        errors.ttl = "TTL must be between 0 and 2,147,483,647.";
      }
    }
  }

  if (state.type === "NS" && state.routing_policy !== "simple") {
    errors.routing_policy = "NS records only support simple routing.";
  }

  if (state.routing_policy !== "simple") {
    if (!state.set_identifier.trim()) {
      errors.set_identifier =
        "Record ID (Differentiator) is required for non-simple routing.";
    }
    if (state.routing_policy === "weighted") {
      const wStr = state.weight.trim();
      const wNum = Number(wStr);
      if (!wStr || !/^\d+$/.test(wStr) || wNum < 0 || wNum > 255) {
        errors.weight = "Weight must be an integer between 0 and 255.";
      }
    } else if (state.routing_policy === "latency") {
      if (!state.latency_region.trim()) {
        errors.latency_region = "An AWS Region is required for latency routing.";
      }
    } else if (state.routing_policy === "geolocation") {
      if (
        state.geo_location_type === "continent" &&
        !state.geo_continent.trim()
      ) {
        errors.routing_config = "Select a continent.";
      } else if (
        state.geo_location_type === "country" &&
        !state.geo_country.trim()
      ) {
        errors.routing_config = "Select a country.";
      }
    }
  }

  return errors;
}

export async function fetchHostedZone(zoneId: string): Promise<HostedZoneBasic> {
  return apiFetch<HostedZoneBasic>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}`,
  );
}

export async function fetchRecord(
  zoneId: string,
  recordId: string,
): Promise<RecordSetItem> {
  return apiFetch<RecordSetItem>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records/${encodeURIComponent(recordId)}`,
  );
}

export async function createRecordsBatch(
  zoneId: string,
  records: RecordSetPayload[],
): Promise<RecordSetItem[]> {
  return apiFetch<RecordSetItem[]>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records:batch`,
    {
      method: "POST",
      body: JSON.stringify({ records }),
    },
  );
}

export async function updateRecord(
  zoneId: string,
  recordId: string,
  payload: RecordSetPayload,
): Promise<RecordSetItem> {
  return apiFetch<RecordSetItem>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/records/${encodeURIComponent(recordId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchAliasTargets(
  serviceType?: string,
): Promise<AliasTargetMetaItem[]> {
  const qs =
    serviceType && serviceType !== "all"
      ? `?type=${encodeURIComponent(serviceType)}`
      : "";
  return apiFetch<AliasTargetMetaItem[]>(`/api/v1/meta/alias-targets${qs}`);
}

export async function importZoneFile(
  zoneId: string,
  content: string,
  mode: ImportMode,
  dryRun: boolean,
): Promise<BindImportResult> {
  const sp = new URLSearchParams({
    mode,
    dry_run: dryRun ? "true" : "false",
  });
  return apiFetch<BindImportResult>(
    `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/import?${sp.toString()}`,
    {
      method: "POST",
      body: JSON.stringify({ content }),
    },
  );
}

export function getZoneExportUrl(
  zoneId: string,
  format: "bind" | "json",
): string {
  return `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/export?format=${format}`;
}
