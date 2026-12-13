import type { PropertyFilterProps } from "@cloudscape-design/components/property-filter";
import type {
  ListRecordsParams,
  RecordSortField,
  SortOrder,
} from "@/lib/records-api";

export const VALID_RECORD_SORT_FIELDS: readonly RecordSortField[] = [
  "name",
  "type",
  "ttl",
];

export const RECORD_TYPES = [
  "A",
  "AAAA",
  "CNAME",
  "TXT",
  "MX",
  "NS",
  "PTR",
  "SRV",
  "CAA",
  "SOA",
  "SPF",
  "NAPTR",
] as const;

export const ROUTING_POLICIES = [
  "simple",
  "weighted",
  "latency",
  "failover",
  "geolocation",
  "multivalue",
] as const;

export const DEFAULT_RECORD_PAGE_SIZE = 50; // UNVERIFIED-UI

export interface RecordUrlState {
  page: number;
  pageSize: number;
  sort?: RecordSortField;
  order: SortOrder;
  query: PropertyFilterProps.Query;
}

export interface SearchParamsLike {
  get(name: string): string | null;
}

function isValidSortField(value: string | null): value is RecordSortField {
  return (
    value !== null &&
    (VALID_RECORD_SORT_FIELDS as readonly string[]).includes(value)
  );
}

function isValidOrder(value: string | null): value is SortOrder {
  return value === "asc" || value === "desc";
}

function parsePositiveInt(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}

function parseTokensParam(
  rawTokens: string | null,
  rawOp: string | null,
): PropertyFilterProps.Query {
  const operation: "and" | "or" = rawOp === "or" ? "or" : "and";
  if (!rawTokens) {
    return { tokens: [], operation };
  }

  try {
    const parsed: unknown = JSON.parse(rawTokens);
    if (!Array.isArray(parsed)) {
      return { tokens: [], operation };
    }

    const tokens: PropertyFilterProps.Token[] = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const record = item as Record<string, unknown>;
      if (
        typeof record.operator !== "string" ||
        (typeof record.value !== "string" && !Array.isArray(record.value))
      ) {
        continue;
      }
      const token: PropertyFilterProps.Token = {
        operator: record.operator as PropertyFilterProps.ComparisonOperator,
        value: record.value,
      };
      if (typeof record.propertyKey === "string" && record.propertyKey) {
        token.propertyKey = record.propertyKey;
      }
      tokens.push(token);
    }
    return { tokens, operation };
  } catch {
    return { tokens: [], operation };
  }
}

function extractTokenStrings(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  if (Array.isArray(value)) {
    return value
      .filter((v): v is string => typeof v === "string")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

export function tokensToRecordApiParams(
  query: PropertyFilterProps.Query,
): Pick<ListRecordsParams, "q" | "type" | "routing_policy" | "alias"> {
  const result: Pick<
    ListRecordsParams,
    "q" | "type" | "routing_policy" | "alias"
  > = {};

  const includeTypes: string[] = [];
  const includeTypeSet = new Set<string>();
  const excludeTypeSet = new Set<string>();

  for (const token of query.tokens) {
    const values = extractTokenStrings(token.value);
    if (values.length === 0) {
      continue;
    }

    if (token.propertyKey === "type") {
      for (const rawVal of values) {
        const upper = rawVal.toUpperCase();
        if (token.operator === "!=") {
          excludeTypeSet.add(upper);
        } else if (!includeTypeSet.has(upper)) {
          includeTypeSet.add(upper);
          includeTypes.push(upper);
        }
      }
    } else if (token.propertyKey === "routing_policy") {
      if (token.operator !== "!=") {
        const normalized = values[0].toLowerCase();
        if ((ROUTING_POLICIES as readonly string[]).includes(normalized)) {
          result.routing_policy = normalized;
        }
      }
    } else if (token.propertyKey === "alias") {
      const normalized = values[0].toLowerCase();
      if (normalized === "yes" || normalized === "true") {
        result.alias = token.operator === "!=" ? "no" : "yes";
      } else if (normalized === "no" || normalized === "false") {
        result.alias = token.operator === "!=" ? "yes" : "no";
      }
    } else if (!token.propertyKey || token.propertyKey === "name") {
      if (token.operator !== "!=" && token.operator !== "!:") {
        result.q = values[0];
      }
    }
  }

  if (includeTypes.length > 0) {
    const filtered = includeTypes.filter((t) => !excludeTypeSet.has(t));
    if (filtered.length > 0) {
      result.type = filtered;
    }
  } else if (excludeTypeSet.size > 0) {
    const remaining = RECORD_TYPES.filter((t) => !excludeTypeSet.has(t));
    if (remaining.length > 0) {
      result.type = remaining;
    }
  }

  return result;
}

export function parseRecordUrlState(
  searchParams: SearchParamsLike,
  defaultPageSize: number = DEFAULT_RECORD_PAGE_SIZE,
): RecordUrlState {
  const page = parsePositiveInt(searchParams.get("page")) ?? 1;
  const rawPageSize = parsePositiveInt(searchParams.get("page_size"));
  const pageSize =
    rawPageSize !== null && rawPageSize <= 100 ? rawPageSize : defaultPageSize;

  const rawSort = searchParams.get("sort");
  const sort: RecordSortField | undefined = isValidSortField(rawSort)
    ? rawSort
    : undefined;

  const rawOrder = searchParams.get("order");
  const order: SortOrder = isValidOrder(rawOrder) ? rawOrder : "asc";

  const query = parseTokensParam(
    searchParams.get("tokens"),
    searchParams.get("op"),
  );

  return {
    page,
    pageSize,
    sort,
    order,
    query,
  };
}

export function serializeRecordUrlState(
  state: RecordUrlState,
  defaultPageSize: number = DEFAULT_RECORD_PAGE_SIZE,
): URLSearchParams {
  const sp = new URLSearchParams();

  if (state.page > 1) {
    sp.set("page", String(state.page));
  }
  if (state.pageSize !== defaultPageSize) {
    sp.set("page_size", String(state.pageSize));
  }
  if (state.sort) {
    sp.set("sort", state.sort);
  }
  if (state.order !== "asc") {
    sp.set("order", state.order);
  }
  if (state.query.tokens.length > 0) {
    sp.set("tokens", JSON.stringify(state.query.tokens));
    if (state.query.operation === "or") {
      sp.set("op", "or");
    }
  }

  return sp;
}

export function recordUrlStateToApiParams(
  state: RecordUrlState,
): ListRecordsParams {
  const filterParams = tokensToRecordApiParams(state.query);
  return {
    ...filterParams,
    ...(state.sort ? { sort: state.sort, order: state.order } : {}),
    page: state.page,
    page_size: state.pageSize,
  };
}
