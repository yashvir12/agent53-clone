"use client";

import { useMemo, useRef } from "react";
import { useCollection } from "@cloudscape-design/collection-hooks";
import { useQuery } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator, {
  type StatusIndicatorProps,
} from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import { ApiError } from "@/lib/api";
import { listDomainRequests, type DomainRequestOut } from "@/lib/extras-api";
import { useRegisterShellPage } from "@/lib/shell-context";

const PAGE_SIZE = 10;

function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

function getRequestStatusType(status: string): StatusIndicatorProps.Type {
  if (status === "SUCCESSFUL") return "success";
  if (status === "IN_PROGRESS") return "in-progress";
  if (status === "FAILED") return "error";
  return "info";
}

export default function DomainRequestsPage() {
  const filterRef = useRef<TextFilterProps.Ref>(null);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
  });

  const requestsQuery = useQuery({
    queryKey: ["domains", "requests"],
    queryFn: listDomainRequests,
  });

  const allRequests = requestsQuery.data ?? [];

  const {
    items,
    filteredItemsCount,
    collectionProps,
    filterProps,
    paginationProps,
    actions,
  } = useCollection(allRequests, {
    filtering: {
      filteringFunction: (item, filteringText) => {
        const needle = filteringText.trim().toLowerCase();
        if (!needle) return true;
        return (
          item.id.toLowerCase().includes(needle) ||
          item.domain_name.toLowerCase().includes(needle) ||
          item.operation_type.toLowerCase().includes(needle) ||
          item.status.toLowerCase().includes(needle) ||
          item.message.toLowerCase().includes(needle)
        );
      },
    },
    pagination: { pageSize: PAGE_SIZE },
    sorting: {
      defaultState: {
        sortingColumn: { sortingField: "submitted_at" },
        isDescending: true,
      },
    },
  });

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<DomainRequestOut>[]
  >(
    () => [
      {
        id: "id",
        header: "Request ID",
        isRowHeader: true,
        sortingField: "id",
        cell: (item) => item.id,
      },
      {
        id: "domain_name",
        header: "Domain name",
        sortingField: "domain_name",
        cell: (item) => <Box variant="strong">{item.domain_name}</Box>,
      },
      {
        id: "operation_type",
        header: "Operation type",
        sortingField: "operation_type",
        cell: (item) => item.operation_type,
      },
      {
        id: "status",
        header: "Status",
        sortingField: "status",
        cell: (item) => (
          <StatusIndicator type={getRequestStatusType(item.status)}>
            {item.status}
          </StatusIndicator>
        ),
      },
      {
        id: "message",
        header: "Message",
        sortingField: "message",
        cell: (item) => item.message || "-",
      },
      {
        id: "submitted_at",
        header: "Submitted at",
        sortingField: "submitted_at",
        cell: (item) => formatUtcTimestamp(item.submitted_at),
      },
    ],
    []
  );

  const emptyState = useMemo(() => {
    if (requestsQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading domain requests" // UNVERIFIED-UI
            action={
              <Button onClick={() => void requestsQuery.refetch()}>Retry</Button>
            }
          >
            {requestsQuery.error instanceof ApiError
              ? requestsQuery.error.message
              : "Unable to load domain requests."}
          </Alert>
        </Box>
      );
    }

    if (filterProps.filteringText.trim().length > 0) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching domain requests</Box>
            <Box variant="p" color="text-body-secondary">
              No requests match &ldquo;{filterProps.filteringText}&rdquo;.
            </Box>
            <Button onClick={() => actions.setFiltering("")}>
              Clear filter
            </Button>
          </SpaceBetween>
        </Box>
      );
    }

    return (
      <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
        <SpaceBetween size="m">
          <Box variant="strong">No domain requests</Box>
          <Box variant="p" color="text-body-secondary">
            Domain registration, renewal, and transfer requests will appear
            here.
          </Box>
        </SpaceBetween>
      </Box>
    );
  }, [actions, filterProps.filteringText, requestsQuery]);

  return (
    <Table
      {...collectionProps}
      variant="full-page"
      stickyHeader
      wrapLines
      trackBy="id"
      items={items}
      columnDefinitions={columnDefinitions}
      loading={requestsQuery.isLoading}
      loadingText="Loading domain requests"
      empty={emptyState}
      ariaLabels={{
        tableLabel: "Domain requests",
      }}
      header={
        <Header
          variant="awsui-h1-sticky"
          counter={requestsQuery.data ? `(${allRequests.length})` : undefined}
          actions={
            <Button
              iconName="refresh"
              loading={requestsQuery.isFetching}
              onClick={() => void requestsQuery.refetch()}
            >
              Refresh
            </Button>
          }
        >
          Requests
        </Header>
      }
      filter={
        <SpaceBetween size="s">
          {requestsQuery.isError && allRequests.length > 0 && (
            <Alert
              type="error"
              action={
                <Button onClick={() => void requestsQuery.refetch()}>
                  Retry
                </Button>
              }
            >
              {requestsQuery.error instanceof ApiError
                ? requestsQuery.error.message
                : "Unable to refresh domain requests."}
            </Alert>
          )}
          <TextFilter
            ref={filterRef}
            {...filterProps}
            filteringAriaLabel="Filter domain requests"
            filteringPlaceholder="Find domain requests" // UNVERIFIED-UI
            filteringClearAriaLabel="Clear filter"
            countText={
              filterProps.filteringText
                ? `${filteredItemsCount ?? items.length} ${
                    (filteredItemsCount ?? items.length) === 1
                      ? "match"
                      : "matches"
                  }`
                : undefined
            }
          />
        </SpaceBetween>
      }
      pagination={
        <Pagination
          {...paginationProps}
          ariaLabels={{
            nextPageLabel: "Next page",
            previousPageLabel: "Previous page",
            paginationLabel: "Domain requests pagination",
            pageLabel: (pageNumber) => `Page ${pageNumber}`,
          }}
        />
      }
    />
  );
}
