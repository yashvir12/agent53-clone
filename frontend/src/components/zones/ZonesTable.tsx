"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import CollectionPreferences, {
  type CollectionPreferencesProps,
} from "@cloudscape-design/components/collection-preferences";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import PropertyFilter, {
  type PropertyFilterProps,
} from "@cloudscape-design/components/property-filter";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import { ApiError } from "@/lib/api";
import { useShortcuts } from "@/lib/shortcuts";
import {
  DEFAULT_ZONE_PAGE_SIZE,
  parseZoneUrlState,
  serializeZoneUrlState,
  zoneUrlStateToApiParams,
  type ZoneUrlState,
} from "@/lib/zone-query";
import {
  listHostedZones,
  type HostedZoneSummary,
  type ZoneSortField,
} from "@/lib/zones-api";

const PREFS_STORAGE_KEY = "r53_zones_prefs";

interface ZonesPreferences {
  pageSize: number;
  visibleContent: readonly string[];
  wrapLines: boolean;
}

const DEFAULT_PREFS: ZonesPreferences = {
  pageSize: DEFAULT_ZONE_PAGE_SIZE,
  visibleContent: [
    "name",
    "type",
    "created_by",
    "record_count",
    "comment",
    "id",
  ],
  wrapLines: false,
};

let cachedPrefs: ZonesPreferences = DEFAULT_PREFS;
let prefsLoaded = false;
const prefsListeners = new Set<() => void>();

function readPrefsFromStorage(): ZonesPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_PREFS;
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_PREFS;
    }
    const parsed = JSON.parse(raw) as Partial<ZonesPreferences>;
    const pageSize =
      typeof parsed.pageSize === "number" &&
      [10, 20, 50, 100].includes(parsed.pageSize)
        ? parsed.pageSize
        : DEFAULT_PREFS.pageSize;
    const visibleContent = Array.isArray(parsed.visibleContent)
      ? parsed.visibleContent.filter((c): c is string => typeof c === "string")
      : DEFAULT_PREFS.visibleContent;
    const wrapLines =
      typeof parsed.wrapLines === "boolean"
        ? parsed.wrapLines
        : DEFAULT_PREFS.wrapLines;
    return {
      pageSize,
      visibleContent: visibleContent.includes("name")
        ? visibleContent
        : ["name", ...visibleContent],
      wrapLines,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function getPrefsSnapshot(): ZonesPreferences {
  if (!prefsLoaded && typeof window !== "undefined") {
    prefsLoaded = true;
    cachedPrefs = readPrefsFromStorage();
  }
  return cachedPrefs;
}

function getPrefsServerSnapshot(): ZonesPreferences {
  return DEFAULT_PREFS;
}

function subscribePrefs(listener: () => void): () => void {
  prefsListeners.add(listener);
  return () => {
    prefsListeners.delete(listener);
  };
}

function saveZonesPreferences(next: ZonesPreferences): void {
  prefsLoaded = true;
  cachedPrefs = next;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
  for (const listener of prefsListeners) {
    listener();
  }
}

const FILTERING_PROPERTIES: PropertyFilterProps.FilteringProperty[] = [
  {
    key: "name",
    propertyLabel: "Hosted zone name",
    groupValuesLabel: "Hosted zone name values",
    operators: [":", "="],
  },
  {
    key: "type",
    propertyLabel: "Type",
    groupValuesLabel: "Type values",
    operators: ["=", "!="],
  },
  {
    key: "created_by",
    propertyLabel: "Created by",
    groupValuesLabel: "Created by values",
    operators: [":", "="],
  },
  {
    key: "comment",
    propertyLabel: "Description",
    groupValuesLabel: "Description values",
    operators: [":", "="],
  },
  {
    key: "id",
    propertyLabel: "Hosted zone ID",
    groupValuesLabel: "Hosted zone ID values",
    operators: [":", "="],
  },
];

const PROPERTY_FILTER_I18N: PropertyFilterProps.I18nStrings = {
  filteringAriaLabel: "Filter hosted zones",
  dismissAriaLabel: "Dismiss",
  filteringPlaceholder: "Find hosted zones", // UNVERIFIED-UI
  groupValuesText: "Values",
  groupPropertiesText: "Properties",
  operatorsText: "Operators",
  operationAndText: "and",
  operationOrText: "or",
  operatorLessText: "Less than",
  operatorLessOrEqualText: "Less than or equal",
  operatorGreaterText: "Greater than",
  operatorGreaterOrEqualText: "Greater than or equal",
  operatorContainsText: "Contains",
  operatorDoesNotContainText: "Does not contain",
  operatorEqualsText: "Equals",
  operatorDoesNotEqualText: "Does not equal",
  editTokenHeader: "Edit filter",
  propertyText: "Property",
  operatorText: "Operator",
  valueText: "Value",
  cancelActionText: "Cancel",
  applyActionText: "Apply",
  allPropertiesLabel: "All properties",
  tokenLimitShowMore: "Show more",
  tokenLimitShowFewer: "Show fewer",
  clearFiltersText: "Clear filters",
  removeTokenButtonAriaLabel: (token) =>
    `Remove token ${token.propertyKey ?? ""} ${token.operator} ${token.value}`,
  enteredTextLabel: (text) => `Use: "${text}"`,
};

export interface ZonesTableProps {
  onEditZone: (zone: HostedZoneSummary) => void;
  onDeleteZone: (zone: HostedZoneSummary) => void;
}

export function ZonesTable({ onEditZone, onDeleteZone }: ZonesTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const prefs = useSyncExternalStore(
    subscribePrefs,
    getPrefsSnapshot,
    getPrefsServerSnapshot,
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const filterRef = useRef<PropertyFilterProps.Ref>(null);

  useShortcuts({
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: () => router.push("/route53/v2/hostedzones/create"),
  });

  const urlState = useMemo(
    () => parseZoneUrlState(searchParams, prefs.pageSize),
    [prefs.pageSize, searchParams],
  );
  const urlQueryKey = useMemo(
    () => JSON.stringify(urlState.query),
    [urlState.query],
  );

  const [draftFilter, setDraftFilter] = useState<{
    baseKey: string;
    query: PropertyFilterProps.Query;
  } | null>(null);

  const activeFilterQuery =
    draftFilter && draftFilter.baseKey === urlQueryKey
      ? draftFilter.query
      : urlState.query;

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const pushUrlState = useCallback(
    (nextPartial: Partial<ZoneUrlState>, mode: "push" | "replace" = "push") => {
      const nextState: ZoneUrlState = {
        ...urlState,
        ...nextPartial,
      };
      const sp = serializeZoneUrlState(nextState, prefs.pageSize);
      const qs = sp.toString();
      const target = qs ? `${pathname}?${qs}` : pathname;
      if (mode === "replace") {
        router.replace(target);
      } else {
        router.push(target);
      }
    },
    [pathname, prefs.pageSize, router, urlState],
  );

  const handleFilterChange = useCallback(
    (nextQuery: PropertyFilterProps.Query) => {
      setDraftFilter({ baseKey: urlQueryKey, query: nextQuery });
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        pushUrlState({ query: nextQuery, page: 1 }, "replace");
      }, 300);
    },
    [pushUrlState, urlQueryKey],
  );

  const apiParams = useMemo(
    () => zoneUrlStateToApiParams(urlState),
    [urlState],
  );

  const zonesQuery = useQuery({
    queryKey: ["hostedzones", apiParams],
    queryFn: () => listHostedZones(apiParams),
    placeholderData: keepPreviousData,
  });

  const items = useMemo(
    () => zonesQuery.data?.items ?? [],
    [zonesQuery.data?.items],
  );
  const totalCount = zonesQuery.data?.total ?? 0;

  const selectedZone = useMemo(
    () => items.find((z) => z.id === selectedId) ?? null,
    [items, selectedId],
  );

  const filteringOptions = useMemo<PropertyFilterProps.FilteringOption[]>(() => {
    const options: PropertyFilterProps.FilteringOption[] = [
      { propertyKey: "type", value: "public" },
      { propertyKey: "type", value: "private" },
    ];
    const seen = new Set<string>();
    for (const item of items) {
      for (const [key, val] of [
        ["name", item.name],
        ["created_by", item.created_by],
        ["id", item.id],
      ] as const) {
        if (val && !seen.has(`${key}:${val}`)) {
          seen.add(`${key}:${val}`);
          options.push({ propertyKey: key, value: val });
        }
      }
    }
    return options;
  }, [items]);

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<HostedZoneSummary>[]
  >(
    () => [
      {
        id: "name",
        header: "Hosted zone name",
        sortingField: "name",
        cell: (item) => (
          <Link
            href={`/route53/v2/hostedzones/${item.id}`}
            onFollow={(event) => {
              event.preventDefault();
              router.push(`/route53/v2/hostedzones/${item.id}`);
            }}
          >
            {item.name}
          </Link>
        ),
      },
      {
        id: "type",
        header: "Type",
        sortingField: "type",
        cell: (item) => (item.is_private ? "Private" : "Public"),
      },
      {
        id: "created_by",
        header: "Created by",
        sortingField: "created_by",
        cell: (item) => item.created_by,
      },
      {
        id: "record_count",
        header: "Record count",
        sortingField: "record_count",
        cell: (item) => item.record_count,
      },
      {
        id: "comment",
        header: "Description",
        sortingField: "comment",
        cell: (item) => item.comment || "-",
      },
      {
        id: "id",
        header: "Hosted zone ID",
        sortingField: "id",
        cell: (item) => item.id,
      },
    ],
    [router],
  );

  const pagesCount = Math.max(1, Math.ceil(totalCount / urlState.pageSize));

  const emptyState = useMemo(() => {
    if (zonesQuery.isError) {
      const errorMessage =
        zonesQuery.error instanceof ApiError
          ? zonesQuery.error.message
          : "Unable to load hosted zones.";
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <SpaceBetween size="m">
            <Alert
              type="error"
              header="Error loading hosted zones"
              action={
                <Button onClick={() => void zonesQuery.refetch()}>Retry</Button>
              }
            >
              {errorMessage}
            </Alert>
          </SpaceBetween>
        </Box>
      );
    }

    if (urlState.query.tokens.length > 0) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching hosted zones</Box>
            <Box variant="p" color="text-body-secondary">
              No hosted zones match the current filter criteria.
            </Box>
            <Button
              onClick={() =>
                handleFilterChange({ tokens: [], operation: "and" })
              }
            >
              Clear filter
            </Button>
          </SpaceBetween>
        </Box>
      );
    }

    return (
      <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
        <SpaceBetween size="m">
          <Box variant="strong">No hosted zones</Box>
          <Box variant="p" color="text-body-secondary">
            Create a hosted zone to start managing DNS records for your domain.
          </Box>
          <Button
            variant="primary"
            onClick={() => router.push("/route53/v2/hostedzones/create")}
          >
            Create hosted zone
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [
    handleFilterChange,
    router,
    urlState.query.tokens.length,
    zonesQuery,
  ]);

  const handlePreferencesConfirm: CollectionPreferencesProps["onConfirm"] = ({
    detail,
  }) => {
    const nextPageSize = detail.pageSize ?? prefs.pageSize;
    const nextVisibleContent = detail.visibleContent ?? prefs.visibleContent;
    const nextWrapLines = detail.wrapLines ?? prefs.wrapLines;

    saveZonesPreferences({
      pageSize: nextPageSize,
      visibleContent: nextVisibleContent,
      wrapLines: nextWrapLines,
    });

    if (nextPageSize !== urlState.pageSize) {
      const sp = serializeZoneUrlState(
        { ...urlState, pageSize: nextPageSize, page: 1 },
        nextPageSize,
      );
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    }
  };

  return (
    <>
      <Table
        variant="full-page"
        selectionType="single"
        stickyHeader
        trackBy="id"
        items={items}
        columnDefinitions={columnDefinitions}
        visibleColumns={prefs.visibleContent}
        wrapLines={prefs.wrapLines}
        loading={zonesQuery.isLoading}
        loadingText="Loading hosted zones"
        selectedItems={selectedZone ? [selectedZone] : []}
        onSelectionChange={({ detail }) => {
          setSelectedId(detail.selectedItems[0]?.id ?? null);
        }}
        sortingColumn={{ sortingField: urlState.sort }}
        sortingDescending={urlState.order === "desc"}
        onSortingChange={({ detail }) => {
          const field = detail.sortingColumn.sortingField as
            | ZoneSortField
            | undefined;
          if (!field) return;
          pushUrlState({
            sort: field,
            order: detail.isDescending ? "desc" : "asc",
            page: 1,
          });
        }}
        empty={emptyState}
        ariaLabels={{
          selectionGroupLabel: "Hosted zone selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Hosted zones",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={zonesQuery.data ? `(${totalCount})` : undefined}
            info={
              <Link variant="info" onFollow={() => setInfoOpen(true)}>
                Info
              </Link>
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  iconName="refresh"
                  ariaLabel="Refresh hosted zones"
                  loading={zonesQuery.isFetching}
                  onClick={() => void zonesQuery.refetch()}
                />
                <Button
                  disabled={!selectedZone}
                  onClick={() => {
                    if (selectedZone) {
                      router.push(`/route53/v2/hostedzones/${selectedZone.id}`);
                    }
                  }}
                >
                  View details
                </Button>
                <Button
                  disabled={!selectedZone}
                  onClick={() => {
                    if (selectedZone) {
                      onEditZone(selectedZone);
                    }
                  }}
                >
                  Edit
                </Button>
                <Button
                  disabled={!selectedZone}
                  onClick={() => {
                    if (selectedZone) {
                      onDeleteZone(selectedZone);
                    }
                  }}
                >
                  Delete
                </Button>
                <Button
                  variant="primary"
                  onClick={() => router.push("/route53/v2/hostedzones/create")}
                >
                  Create hosted zone
                </Button>
              </SpaceBetween>
            }
          >
            Hosted zones
          </Header>
        }
        filter={
          <SpaceBetween size="s">
            {zonesQuery.isError && items.length > 0 && (
              <Alert
                type="error"
                action={
                  <Button onClick={() => void zonesQuery.refetch()}>
                    Retry
                  </Button>
                }
              >
                {zonesQuery.error instanceof ApiError
                  ? zonesQuery.error.message
                  : "Unable to refresh hosted zones."}
              </Alert>
            )}
            <PropertyFilter
              ref={filterRef}
              query={activeFilterQuery}
              onChange={({ detail }) => handleFilterChange(detail)}
              filteringProperties={FILTERING_PROPERTIES}
              filteringOptions={filteringOptions}
              i18nStrings={PROPERTY_FILTER_I18N}
              countText={
                zonesQuery.data
                  ? `${totalCount} ${totalCount === 1 ? "match" : "matches"}`
                  : undefined
              }
              expandToViewport
            />
          </SpaceBetween>
        }
        pagination={
          <Pagination
            currentPageIndex={urlState.page}
            pagesCount={pagesCount}
            onChange={({ detail }) =>
              pushUrlState({ page: detail.currentPageIndex })
            }
            ariaLabels={{
              nextPageLabel: "Next page",
              previousPageLabel: "Previous page",
              pageLabel: (pageNumber) => `Page ${pageNumber}`,
            }}
          />
        }
        preferences={
          <CollectionPreferences
            title="Preferences"
            confirmLabel="Confirm"
            cancelLabel="Cancel"
            preferences={{
              pageSize: prefs.pageSize,
              visibleContent: prefs.visibleContent,
              wrapLines: prefs.wrapLines,
            }}
            onConfirm={handlePreferencesConfirm}
            pageSizePreference={{
              title: "Page size",
              options: [
                { value: 10, label: "10 hosted zones" },
                { value: 20, label: "20 hosted zones" },
                { value: 50, label: "50 hosted zones" },
                { value: 100, label: "100 hosted zones" },
              ],
            }}
            visibleContentPreference={{
              title: "Select visible columns",
              options: [
                {
                  label: "Hosted zone properties",
                  options: [
                    {
                      id: "name",
                      label: "Hosted zone name",
                      editable: false,
                    },
                    { id: "type", label: "Type" },
                    { id: "created_by", label: "Created by" },
                    { id: "record_count", label: "Record count" },
                    { id: "comment", label: "Description" },
                    { id: "id", label: "Hosted zone ID" },
                  ],
                },
              ],
            }}
            wrapLinesPreference={{
              label: "Wrap lines",
              description: "Check to see all the text and wrap the lines",
            }}
          />
        }
      />

      <Modal
        visible={infoOpen}
        onDismiss={() => setInfoOpen(false)}
        header="Hosted zones"
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setInfoOpen(false)}>
              Close
            </Button>
          </Box>
        }
      >
        <Box variant="p">
          A hosted zone is a container for records, and records contain
          information about how you want to route traffic for a specific domain.
          Public hosted zones route traffic on the internet; private hosted
          zones route traffic within one or more Amazon VPCs.
        </Box>
      </Modal>
    </>
  );
}
