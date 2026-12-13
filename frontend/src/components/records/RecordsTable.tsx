"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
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
import { DeleteRecordsModal } from "@/components/records/DeleteRecordsModal";
import { ApiError } from "@/lib/api";
import {
  DEFAULT_RECORD_PAGE_SIZE,
  parseRecordUrlState,
  RECORD_TYPES,
  recordUrlStateToApiParams,
  ROUTING_POLICIES,
  serializeRecordUrlState,
  type RecordUrlState,
} from "@/lib/record-query";
import {
  getExportUrl,
  listRecords,
  type RecordSetItem,
  type RecordSortField,
} from "@/lib/records-api";

const PREFS_STORAGE_KEY = "r53_records_prefs";

interface RecordsPreferences {
  pageSize: number;
  visibleContent: readonly string[];
  wrapLines: boolean;
}

const DEFAULT_PREFS: RecordsPreferences = {
  pageSize: DEFAULT_RECORD_PAGE_SIZE,
  visibleContent: [
    "name",
    "type",
    "routing_policy",
    "set_identifier",
    "alias",
    "value",
    "ttl",
    "evaluate_target_health",
  ],
  wrapLines: true,
};

let cachedPrefs: RecordsPreferences = DEFAULT_PREFS;
let prefsLoaded = false;
const prefsListeners = new Set<() => void>();

function readPrefsFromStorage(): RecordsPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_PREFS;
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_PREFS;
    }
    const parsed = JSON.parse(raw) as Partial<RecordsPreferences>;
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

function getPrefsSnapshot(): RecordsPreferences {
  if (!prefsLoaded && typeof window !== "undefined") {
    prefsLoaded = true;
    cachedPrefs = readPrefsFromStorage();
  }
  return cachedPrefs;
}

function getPrefsServerSnapshot(): RecordsPreferences {
  return DEFAULT_PREFS;
}

function subscribePrefs(listener: () => void): () => void {
  prefsListeners.add(listener);
  return () => {
    prefsListeners.delete(listener);
  };
}

function saveRecordsPreferences(next: RecordsPreferences): void {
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

const ROUTING_POLICY_LABELS: Record<string, string> = {
  simple: "Simple",
  weighted: "Weighted",
  latency: "Latency",
  failover: "Failover",
  geolocation: "Geolocation",
  multivalue: "Multivalue answer",
};

function formatRoutingPolicy(policy: string): string {
  const normalized = String(policy).toLowerCase();
  if (ROUTING_POLICY_LABELS[normalized]) {
    return ROUTING_POLICY_LABELS[normalized];
  }
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function formatAliasValue(value: string): string {
  const normalized = String(value).toLowerCase();
  return normalized === "yes" ? "Yes" : "No";
}

const FILTERING_PROPERTIES: PropertyFilterProps.FilteringProperty[] = [
  {
    key: "name",
    propertyLabel: "Record name",
    groupValuesLabel: "Record name values",
    operators: [":", "="],
  },
  {
    key: "type",
    propertyLabel: "Record type",
    groupValuesLabel: "Record type values",
    operators: ["=", "!="],
  },
  {
    key: "routing_policy",
    propertyLabel: "Routing policy",
    groupValuesLabel: "Routing policy values",
    operators: [{ operator: "=", format: formatRoutingPolicy }],
  },
  {
    key: "alias",
    propertyLabel: "Alias",
    groupValuesLabel: "Alias values",
    operators: [
      { operator: "=", format: formatAliasValue },
      { operator: "!=", format: formatAliasValue },
    ],
  },
];

const PROPERTY_FILTER_I18N: PropertyFilterProps.I18nStrings = {
  filteringAriaLabel: "Filter records",
  dismissAriaLabel: "Dismiss",
  filteringPlaceholder: "Find records by name, type, or value", // UNVERIFIED-UI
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

function triggerDownload(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export interface RecordsTableProps {
  zoneId: string;
  zoneName: string;
  onImportClick: () => void;
  filterRef?: RefObject<PropertyFilterProps.Ref | null>;
}

export function RecordsTable({
  zoneId,
  zoneName,
  onImportClick,
  filterRef,
}: RecordsTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const prefs = useSyncExternalStore(
    subscribePrefs,
    getPrefsSnapshot,
    getPrefsServerSnapshot,
  );

  const [selectedItems, setSelectedItems] = useState<RecordSetItem[]>([]);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const urlState = useMemo(
    () => parseRecordUrlState(searchParams, prefs.pageSize),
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

  const buildUrlWithTab = useCallback(
    (sp: URLSearchParams): string => {
      const currentTab = searchParams.get("tab");
      if (currentTab && !sp.has("tab")) {
        sp.set("tab", currentTab);
      }
      const qs = sp.toString();
      return qs ? `${pathname}?${qs}` : pathname;
    },
    [pathname, searchParams],
  );

  const pushUrlState = useCallback(
    (
      nextPartial: Partial<RecordUrlState>,
      mode: "push" | "replace" = "push",
    ) => {
      const nextState: RecordUrlState = {
        ...urlState,
        ...nextPartial,
      };
      const sp = serializeRecordUrlState(nextState, prefs.pageSize);
      const target = buildUrlWithTab(sp);
      if (mode === "replace") {
        router.replace(target);
      } else {
        router.push(target);
      }
    },
    [buildUrlWithTab, prefs.pageSize, router, urlState],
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
    () => recordUrlStateToApiParams(urlState),
    [urlState],
  );

  const recordsQuery = useQuery({
    queryKey: ["records", zoneId, apiParams],
    queryFn: () => listRecords(zoneId, apiParams),
    placeholderData: keepPreviousData,
  });

  const items = useMemo(
    () => recordsQuery.data?.items ?? [],
    [recordsQuery.data?.items],
  );
  const totalCount = recordsQuery.data?.total ?? 0;

  const currentSelected = useMemo(() => {
    const byId = new Map(items.map((item) => [item.id, item]));
    return selectedItems
      .map((item) => byId.get(item.id))
      .filter((item): item is RecordSetItem => item !== undefined);
  }, [items, selectedItems]);

  const hasSystemSelected = useMemo(
    () => currentSelected.some((item) => item.is_system),
    [currentSelected],
  );

  const filteringOptions = useMemo<PropertyFilterProps.FilteringOption[]>(() => {
    const options: PropertyFilterProps.FilteringOption[] = [
      ...RECORD_TYPES.map((type) => ({
        propertyKey: "type",
        value: type,
      })),
      ...ROUTING_POLICIES.map((policy) => ({
        propertyKey: "routing_policy",
        value: policy,
        label: formatRoutingPolicy(policy),
      })),
      { propertyKey: "alias", value: "yes", label: "Yes" },
      { propertyKey: "alias", value: "no", label: "No" },
    ];

    const seenNames = new Set<string>();
    for (const item of items) {
      if (item.fqdn && !seenNames.has(item.fqdn)) {
        seenNames.add(item.fqdn);
        options.push({ propertyKey: "name", value: item.fqdn });
      }
    }
    return options;
  }, [items]);

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<RecordSetItem>[]
  >(
    () => [
      {
        id: "name",
        header: "Record name",
        sortingField: "name",
        isRowHeader: true,
        cell: (item) => {
          const editHref = `/route53/v2/hostedzones/${encodeURIComponent(zoneId)}/records/${encodeURIComponent(item.id)}/edit`;
          return (
            <Link
              href={editHref}
              onFollow={(event) => {
                event.preventDefault();
                router.push(editHref);
              }}
            >
              {item.fqdn}
            </Link>
          );
        },
      },
      {
        id: "type",
        header: "Type",
        sortingField: "type",
        cell: (item) => item.type,
      },
      {
        id: "routing_policy",
        header: "Routing policy",
        cell: (item) => formatRoutingPolicy(item.routing_policy),
      },
      {
        id: "set_identifier",
        header: "Differentiator",
        cell: (item) => item.set_identifier || "-",
      },
      {
        id: "alias",
        header: "Alias",
        cell: (item) => (item.is_alias || item.alias !== null ? "Yes" : "No"),
      },
      {
        id: "value",
        header: "Value/Route traffic to",
        cell: (item) => {
          const isAlias = item.is_alias || item.alias !== null;
          if (isAlias) {
            return item.alias?.target ?? "-";
          }
          if (item.values.length === 0) {
            return "-";
          }
          return (
            <div>
              {item.values.map((val, idx) => (
                <div key={`${item.id}-val-${idx}`}>{val}</div>
              ))}
            </div>
          );
        },
      },
      {
        id: "ttl",
        header: "TTL (seconds)",
        sortingField: "ttl",
        cell: (item) =>
          item.ttl !== null && item.ttl !== undefined ? String(item.ttl) : "-",
      },
      {
        id: "evaluate_target_health",
        header: "Evaluate target health",
        cell: (item) => {
          const isAlias = item.is_alias || item.alias !== null;
          if (!isAlias) {
            return "-";
          }
          return item.alias?.evaluate_target_health ? "Yes" : "No";
        },
      },
    ],
    [router, zoneId],
  );

  const pagesCount = Math.max(1, Math.ceil(totalCount / urlState.pageSize));
  const createHref = `/route53/v2/hostedzones/${encodeURIComponent(zoneId)}/records/create`;

  const emptyState = useMemo(() => {
    if (recordsQuery.isError) {
      const errorMessage =
        recordsQuery.error instanceof ApiError
          ? recordsQuery.error.message
          : "Unable to load records.";
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <SpaceBetween size="m">
            <Alert
              type="error"
              header="Error loading records"
              action={
                <Button onClick={() => void recordsQuery.refetch()}>
                  Retry
                </Button>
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
            <Box variant="strong">No matching records</Box>
            <Box variant="p" color="text-body-secondary">
              No records match the current filter criteria.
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
          <Box variant="strong">No records</Box>
          <Box variant="p" color="text-body-secondary">
            Create a DNS record to route traffic for {zoneName}.
          </Box>
          <Button variant="primary" onClick={() => router.push(createHref)}>
            Create record
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [
    createHref,
    handleFilterChange,
    recordsQuery,
    router,
    urlState.query.tokens.length,
    zoneName,
  ]);

  const handlePreferencesConfirm: CollectionPreferencesProps["onConfirm"] = ({
    detail,
  }) => {
    const nextPageSize = detail.pageSize ?? prefs.pageSize;
    const nextVisibleContent = detail.visibleContent ?? prefs.visibleContent;
    const nextWrapLines = detail.wrapLines ?? prefs.wrapLines;

    saveRecordsPreferences({
      pageSize: nextPageSize,
      visibleContent: nextVisibleContent,
      wrapLines: nextWrapLines,
    });

    if (nextPageSize !== urlState.pageSize) {
      const sp = serializeRecordUrlState(
        { ...urlState, pageSize: nextPageSize, page: 1 },
        nextPageSize,
      );
      router.replace(buildUrlWithTab(sp));
    }
  };

  return (
    <>
      <Table
        selectionType="multi"
        stickyHeader
        trackBy="id"
        items={items}
        columnDefinitions={columnDefinitions}
        visibleColumns={prefs.visibleContent}
        wrapLines={prefs.wrapLines}
        loading={recordsQuery.isLoading}
        loadingText="Loading records"
        selectedItems={currentSelected}
        onSelectionChange={({ detail }) => {
          setSelectedItems([...detail.selectedItems]);
        }}
        sortingColumn={
          urlState.sort ? { sortingField: urlState.sort } : undefined
        }
        sortingDescending={urlState.order === "desc"}
        onSortingChange={({ detail }) => {
          const field = detail.sortingColumn.sortingField as
            | RecordSortField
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
          selectionGroupLabel: "Record selection",
          allItemsSelectionLabel: () => "Select all records",
          itemSelectionLabel: (_data, item) =>
            `Select ${item.fqdn} (${item.type})`,
          tableLabel: "Records",
        }}
        header={
          <Header
            variant="h2"
            counter={recordsQuery.data ? `(${totalCount})` : undefined}
            info={
              <Link variant="info" onFollow={() => setInfoOpen(true)}>
                Info
              </Link>
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={currentSelected.length === 0 || hasSystemSelected}
                  onClick={() => setDeleteModalOpen(true)}
                >
                  Delete record(s)
                </Button>
                <Button onClick={onImportClick}>Import zone file</Button>
                <Button
                  disabled={currentSelected.length !== 1}
                  onClick={() => {
                    if (currentSelected.length === 1) {
                      router.push(
                        `/route53/v2/hostedzones/${encodeURIComponent(zoneId)}/records/${encodeURIComponent(currentSelected[0].id)}/edit`,
                      );
                    }
                  }}
                >
                  Edit record
                </Button>
                <ButtonDropdown
                  items={[
                    { id: "export-bind", text: "Export (BIND)" },
                    { id: "export-json", text: "Export (JSON)" },
                  ]}
                  onItemClick={({ detail }) => {
                    if (detail.id === "export-bind") {
                      triggerDownload(getExportUrl(zoneId, "bind"));
                    } else if (detail.id === "export-json") {
                      triggerDownload(getExportUrl(zoneId, "json"));
                    }
                  }}
                >
                  Actions
                </ButtonDropdown>
                <Button
                  variant="primary"
                  onClick={() => router.push(createHref)}
                >
                  Create record
                </Button>
              </SpaceBetween>
            }
          >
            Records
          </Header>
        }
        filter={
          <SpaceBetween size="s">
            {recordsQuery.isError && items.length > 0 && (
              <Alert
                type="error"
                action={
                  <Button onClick={() => void recordsQuery.refetch()}>
                    Retry
                  </Button>
                }
              >
                {recordsQuery.error instanceof ApiError
                  ? recordsQuery.error.message
                  : "Unable to refresh records."}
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
                recordsQuery.data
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
                { value: 10, label: "10 records" },
                { value: 20, label: "20 records" },
                { value: 50, label: "50 records" },
                { value: 100, label: "100 records" },
              ],
            }}
            visibleContentPreference={{
              title: "Select visible columns",
              options: [
                {
                  label: "Record properties",
                  options: [
                    {
                      id: "name",
                      label: "Record name",
                      editable: false,
                    },
                    { id: "type", label: "Type" },
                    { id: "routing_policy", label: "Routing policy" },
                    { id: "set_identifier", label: "Differentiator" },
                    { id: "alias", label: "Alias" },
                    { id: "value", label: "Value/Route traffic to" },
                    { id: "ttl", label: "TTL (seconds)" },
                    {
                      id: "evaluate_target_health",
                      label: "Evaluate target health",
                    },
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

      <DeleteRecordsModal
        zoneId={zoneId}
        records={currentSelected}
        visible={deleteModalOpen}
        onDismiss={() => setDeleteModalOpen(false)}
        onDeleted={() => setSelectedItems([])}
      />

      <Modal
        visible={infoOpen}
        onDismiss={() => setInfoOpen(false)}
        header="Records"
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setInfoOpen(false)}>
              Close
            </Button>
          </Box>
        }
      >
        <Box variant="p">
          DNS records define how traffic is routed for your domain and
          subdomains. Default apex NS and SOA records are required by the
          hosted zone and cannot be deleted, though their TTL and values can be
          edited.
        </Box>
      </Modal>
    </>
  );
}
