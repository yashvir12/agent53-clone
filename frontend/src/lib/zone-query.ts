import type { PropertyFilterProps } from "@cloudscape-design/components/property-filter";
import type {
  ListHostedZonesParams,
  SortOrder,
  ZoneSortField,
} from "@/types/route53";

export const VALID_SORT_FIELDS: readonly ZoneSortField[] = [
  "name",
  "type",
  "record_count",
  "created_by",
  "comment",
  "id",
];

export const DEFAULT_ZONE_PAGE_SIZE = 20;

export interface ZoneUrlState {
  page: number;
  pageSize: number;
  sort: ZoneSortField;
  order: SortOrder;
  query: PropertyFilterProps.Query;
}

export interface SearchParamsLike {
  get(name: string): string | null;
}

function isValidSortField(value: string | null): value is ZoneSortField {
  return (
    value !== null &&
    (VALID_SORT_FIELDS as readonly string[]).includes(value)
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
        typeof record.value !== "string"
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

export function tokensToApiParams(
  query: PropertyFilterProps.Query,
): Pick<ListHostedZonesParams, "q" | "type" | "name"> {
  const result: Pick<ListHostedZonesParams, "q" | "type" | "name"> = {};

  for (const token of query.tokens) {
    const rawValue = typeof token.value === "string" ? token.value.trim() : "";
    if (!rawValue) {
      continue;
    }

    if (token.propertyKey === "name") {
      if (token.operator !== "!=") {
        result.name = rawValue;
      }
    } else if (token.propertyKey === "type") {
      const normalized = rawValue.toLowerCase();
      if (normalized === "public" || normalized === "private") {
        if (token.operator === "!=") {
          result.type = normalized === "public" ? "private" : "public";
        } else {
          result.type = normalized;
        }
      }
    } else if (
      !token.propertyKey ||
      token.propertyKey === "id" ||
      token.propertyKey === "comment" ||
      token.propertyKey === "created_by"
    ) {
      if (token.operator !== "!=") {
        result.q = rawValue;
      }
    }
  }

  return result;
}

export function parseZoneUrlState(
  searchParams: SearchParamsLike,
  defaultPageSize: number = DEFAULT_ZONE_PAGE_SIZE,
): ZoneUrlState {
  const page = parsePositiveInt(searchParams.get("page")) ?? 1;
  const rawPageSize = parsePositiveInt(searchParams.get("page_size"));
  const pageSize =
    rawPageSize !== null && rawPageSize <= 100 ? rawPageSize : defaultPageSize;

  const rawSort = searchParams.get("sort");
  const sort: ZoneSortField = isValidSortField(rawSort) ? rawSort : "name";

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

export function serializeZoneUrlState(
  state: ZoneUrlState,
  defaultPageSize: number = DEFAULT_ZONE_PAGE_SIZE,
): URLSearchParams {
  const sp = new URLSearchParams();

  if (state.page > 1) {
    sp.set("page", String(state.page));
  }
  if (state.pageSize !== defaultPageSize) {
    sp.set("page_size", String(state.pageSize));
  }
  if (state.sort !== "name") {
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

export function zoneUrlStateToApiParams(
  state: ZoneUrlState,
): ListHostedZonesParams {
  const filterParams = tokensToApiParams(state.query);
  return {
    ...filterParams,
    sort: state.sort,
    order: state.order,
    page: state.page,
    page_size: state.pageSize,
  };
}
