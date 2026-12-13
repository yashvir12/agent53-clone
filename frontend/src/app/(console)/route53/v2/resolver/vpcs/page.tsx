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
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import { ApiError } from "@/lib/api";
import { listResolverVpcs, type ResolverVpcOut } from "@/lib/extras-api";
import { useRegisterShellPage } from "@/lib/shell-context";

const PAGE_SIZE = 10;

export default function ResolverVpcsPage() {
  const filterRef = useRef<TextFilterProps.Ref>(null);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
  });

  const vpcsQuery = useQuery({
    queryKey: ["resolver", "vpcs"],
    queryFn: listResolverVpcs,
  });

  const allVpcs = vpcsQuery.data ?? [];

  const {
    items,
    filteredItemsCount,
    collectionProps,
    filterProps,
    paginationProps,
    actions,
  } = useCollection(allVpcs, {
    filtering: {
      filteringFunction: (item, filteringText) => {
        const needle = filteringText.trim().toLowerCase();
        if (!needle) return true;
        return (
          item.vpc_id.toLowerCase().includes(needle) ||
          item.name.toLowerCase().includes(needle) ||
          item.region.toLowerCase().includes(needle)
        );
      },
    },
    pagination: { pageSize: PAGE_SIZE },
    sorting: {
      defaultState: {
        sortingColumn: { sortingField: "vpc_id" },
      },
    },
  });

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<ResolverVpcOut>[]
  >(
    () => [
      {
        id: "vpc_id",
        header: "VPC ID",
        isRowHeader: true,
        sortingField: "vpc_id",
        cell: (item) => <Box variant="strong">{item.vpc_id}</Box>,
      },
      {
        id: "name",
        header: "Name",
        sortingField: "name",
        cell: (item) => item.name || "-",
      },
      {
        id: "region",
        header: "Region",
        sortingField: "region",
        cell: (item) => item.region,
      },
      {
        id: "dns_support",
        header: "DNS resolution",
        sortingField: "dns_support",
        cell: (item) => (
          <StatusIndicator type={item.dns_support ? "success" : "stopped"}>
            {item.dns_support ? "Enabled" : "Disabled"}
          </StatusIndicator>
        ),
      },
      {
        id: "dns_hostnames",
        header: "DNS hostnames",
        sortingField: "dns_hostnames",
        cell: (item) => (
          <StatusIndicator type={item.dns_hostnames ? "success" : "stopped"}>
            {item.dns_hostnames ? "Enabled" : "Disabled"}
          </StatusIndicator>
        ),
      },
      {
        id: "private_hosted_zone_count",
        header: "Private hosted zones", // UNVERIFIED-UI
        sortingField: "private_hosted_zone_count",
        cell: (item) => item.private_hosted_zone_count,
      },
    ],
    []
  );

  const emptyState = useMemo(() => {
    if (vpcsQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading VPCs" // UNVERIFIED-UI
            action={
              <Button onClick={() => void vpcsQuery.refetch()}>Retry</Button>
            }
          >
            {vpcsQuery.error instanceof ApiError
              ? vpcsQuery.error.message
              : "Unable to load Resolver VPCs."}
          </Alert>
        </Box>
      );
    }

    if (filterProps.filteringText.trim().length > 0) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching VPCs</Box>
            <Box variant="p" color="text-body-secondary">
              No VPCs match &ldquo;{filterProps.filteringText}&rdquo;.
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
          <Box variant="strong">No VPCs</Box>
          <Box variant="p" color="text-body-secondary">
            VPCs available for Route 53 Resolver rules and query logging will
            appear here.
          </Box>
        </SpaceBetween>
      </Box>
    );
  }, [actions, filterProps.filteringText, vpcsQuery]);

  return (
    <Table
      {...collectionProps}
      variant="full-page"
      stickyHeader
      wrapLines
      trackBy="vpc_id"
      items={items}
      columnDefinitions={columnDefinitions}
      loading={vpcsQuery.isLoading}
      loadingText="Loading VPCs"
      empty={emptyState}
      ariaLabels={{
        tableLabel: "Resolver VPCs",
      }}
      header={
        <Header
          variant="awsui-h1-sticky"
          counter={vpcsQuery.data ? `(${allVpcs.length})` : undefined}
          actions={
            <Button
              iconName="refresh"
              loading={vpcsQuery.isFetching}
              onClick={() => void vpcsQuery.refetch()}
            >
              Refresh
            </Button>
          }
        >
          VPCs
        </Header>
      }
      filter={
        <SpaceBetween size="s">
          {vpcsQuery.isError && allVpcs.length > 0 && (
            <Alert
              type="error"
              action={
                <Button onClick={() => void vpcsQuery.refetch()}>Retry</Button>
              }
            >
              {vpcsQuery.error instanceof ApiError
                ? vpcsQuery.error.message
                : "Unable to refresh Resolver VPCs."}
            </Alert>
          )}
          <TextFilter
            ref={filterRef}
            {...filterProps}
            filteringAriaLabel="Filter VPCs"
            filteringPlaceholder="Find VPCs" // UNVERIFIED-UI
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
            paginationLabel: "Resolver VPCs pagination",
            pageLabel: (pageNumber) => `Page ${pageNumber}`,
          }}
        />
      }
    />
  );
}
