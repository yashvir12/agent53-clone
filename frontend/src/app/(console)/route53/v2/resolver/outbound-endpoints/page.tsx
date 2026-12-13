"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useCollection } from "@cloudscape-design/collection-hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator, {
  type StatusIndicatorProps,
} from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import { ApiError } from "@/lib/api";
import {
  createResolverEndpoint,
  deleteResolverEndpoint,
  listResolverEndpoints,
  type ResolverEndpointCreate,
  type ResolverEndpointOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";
import { listVpcs } from "@/lib/zones-api";

const PAGE_SIZE = 10;
const DIRECTION = "OUTBOUND" as const;

interface IpFormRow {
  az: string;
  subnet_id: string;
  ip: string;
}

interface IpFieldErrors {
  az?: string;
  subnet_id?: string;
  ip?: string;
}

function isValidIpv4(value: string): boolean {
  const parts = value.trim().split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number.parseInt(part, 10);
    return n >= 0 && n <= 255;
  });
}

function getEndpointStatusType(status: string): StatusIndicatorProps.Type {
  if (status === "OPERATIONAL") return "success";
  if (status === "ACTION_NEEDED" || status === "DELETING") return "warning";
  return "in-progress";
}

export default function OutboundEndpointsPage() {
  const queryClient = useQueryClient();
  const filterRef = useRef<TextFilterProps.Ref>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ResolverEndpointOut | null>(
    null
  );

  const [name, setName] = useState("");
  const [vpcId, setVpcId] = useState<string | null>(null);
  const [regionOverride, setRegionOverride] = useState<string | null>(null);
  const [ip1, setIp1] = useState<IpFormRow>({
    az: "us-east-1a",
    subnet_id: "subnet-0111a",
    ip: "10.0.1.20",
  });
  const [ip2, setIp2] = useState<IpFormRow>({
    az: "us-east-1b",
    subnet_id: "subnet-0111b",
    ip: "10.0.2.20",
  });

  const [nameError, setNameError] = useState<string | undefined>();
  const [vpcError, setVpcError] = useState<string | undefined>();
  const [regionError, setRegionError] = useState<string | undefined>();
  const [ip1Errors, setIp1Errors] = useState<IpFieldErrors>({});
  const [ip2Errors, setIp2Errors] = useState<IpFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | undefined>();

  const endpointsQuery = useQuery({
    queryKey: ["resolver", "endpoints", DIRECTION],
    queryFn: () => listResolverEndpoints(DIRECTION),
  });

  const vpcsQuery = useQuery({
    queryKey: ["meta", "vpcs"],
    queryFn: listVpcs,
  });

  const allEndpoints = endpointsQuery.data ?? [];
  const vpcs = useMemo(() => vpcsQuery.data ?? [], [vpcsQuery.data]);

  const effectiveVpcId = vpcId ?? vpcs[0]?.vpc_id ?? null;
  const selectedVpc = useMemo(
    () => vpcs.find((v) => v.vpc_id === effectiveVpcId) ?? null,
    [effectiveVpcId, vpcs]
  );
  const effectiveRegion = regionOverride ?? selectedVpc?.region ?? "us-east-1";

  const vpcOptions = useMemo<SelectProps.Option[]>(
    () =>
      vpcs.map((vpc) => ({
        value: vpc.vpc_id,
        label: `${vpc.vpc_id} (${vpc.region}) - ${vpc.name}`,
      })),
    [vpcs]
  );

  const selectedVpcOption = useMemo(
    () => vpcOptions.find((opt) => opt.value === effectiveVpcId) ?? null,
    [effectiveVpcId, vpcOptions]
  );

  const {
    items,
    filteredItemsCount,
    collectionProps,
    filterProps,
    paginationProps,
    actions,
  } = useCollection(allEndpoints, {
    filtering: {
      filteringFunction: (item, filteringText) => {
        const needle = filteringText.trim().toLowerCase();
        if (!needle) return true;
        return (
          item.name.toLowerCase().includes(needle) ||
          item.id.toLowerCase().includes(needle) ||
          item.vpc_id.toLowerCase().includes(needle) ||
          item.region.toLowerCase().includes(needle) ||
          item.status.toLowerCase().includes(needle) ||
          item.ip_addresses.some(
            (addr) =>
              addr.ip.toLowerCase().includes(needle) ||
              addr.az.toLowerCase().includes(needle) ||
              addr.subnet_id.toLowerCase().includes(needle)
          )
        );
      },
    },
    pagination: { pageSize: PAGE_SIZE },
    sorting: {
      defaultState: {
        sortingColumn: { sortingField: "name" },
      },
    },
  });

  const selectedEndpoint = useMemo(
    () => items.find((ep) => ep.id === selectedId) ?? null,
    [items, selectedId]
  );

  const openCreateModal = useCallback(() => {
    const defaultVpc = vpcs[0] ?? null;
    const defaultRegion = defaultVpc?.region ?? "us-east-1";
    setName("");
    setVpcId(defaultVpc?.vpc_id ?? null);
    setRegionOverride(null);
    setIp1({
      az: `${defaultRegion}a`,
      subnet_id: "subnet-0111a",
      ip: "10.0.1.20",
    });
    setIp2({
      az: `${defaultRegion}b`,
      subnet_id: "subnet-0111b",
      ip: "10.0.2.20",
    });
    setNameError(undefined);
    setVpcError(undefined);
    setRegionError(undefined);
    setIp1Errors({});
    setIp2Errors({});
    setSubmitError(undefined);
    setCreateOpen(true);
  }, [vpcs]);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: createOpen || deleteTarget ? undefined : openCreateModal,
  });

  const createMutation = useMutation({
    mutationFn: (payload: ResolverEndpointCreate) =>
      createResolverEndpoint(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: ["resolver", "endpoints"],
      });
      addFlash({
        type: "success",
        content: `Successfully created outbound endpoint ${created.name} (${created.id})`, // UNVERIFIED-UI
      });
      setSelectedId(created.id);
      setCreateOpen(false);
    },
    onError: (err) => {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : "Failed to create outbound endpoint."
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteResolverEndpoint(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["resolver", "endpoints"],
      });
      addFlash({
        type: "success",
        content: `Successfully deleted outbound endpoint ${deleteTarget?.name ?? ""}`, // UNVERIFIED-UI
      });
      setSelectedId(null);
      setDeleteTarget(null);
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to delete outbound endpoint", // UNVERIFIED-UI
        content:
          err instanceof ApiError
            ? err.message
            : "Unable to delete outbound endpoint.",
      });
      setDeleteTarget(null);
    },
  });

  const handleVpcChange = (nextVpcId: string) => {
    const vpc = vpcs.find((v) => v.vpc_id === nextVpcId);
    setVpcId(nextVpcId);
    setVpcError(undefined);
    if (vpc) {
      setRegionOverride(vpc.region);
      setRegionError(undefined);
      setIp1((prev) => ({ ...prev, az: `${vpc.region}a` }));
      setIp2((prev) => ({ ...prev, az: `${vpc.region}b` }));
    }
  };

  const validateIpRow = (row: IpFormRow): IpFieldErrors => {
    const errors: IpFieldErrors = {};
    if (!row.az.trim()) {
      errors.az = "Availability Zone is required.";
    }
    if (!row.subnet_id.trim()) {
      errors.subnet_id = "Subnet ID is required.";
    }
    if (!row.ip.trim()) {
      errors.ip = "IP address is required.";
    } else if (!isValidIpv4(row.ip)) {
      errors.ip = "Enter a valid IPv4 address (for example, 10.0.1.20).";
    }
    return errors;
  };

  const handleCreateSubmit = () => {
    let hasError = false;
    if (!name.trim()) {
      setNameError("Endpoint name is required.");
      hasError = true;
    } else if (name.trim().length > 128) {
      setNameError("Endpoint name must be 128 characters or fewer.");
      hasError = true;
    }

    if (!effectiveVpcId) {
      setVpcError("Select a VPC.");
      hasError = true;
    }

    if (!effectiveRegion.trim()) {
      setRegionError("Region is required.");
      hasError = true;
    }

    const e1 = validateIpRow(ip1);
    const e2 = validateIpRow(ip2);
    setIp1Errors(e1);
    setIp2Errors(e2);
    if (Object.keys(e1).length > 0 || Object.keys(e2).length > 0) {
      hasError = true;
    }

    if (hasError || !effectiveVpcId) {
      return;
    }

    setSubmitError(undefined);
    createMutation.mutate({
      name: name.trim(),
      direction: DIRECTION,
      vpc_id: effectiveVpcId,
      region: effectiveRegion.trim(),
      ip_addresses: [
        {
          az: ip1.az.trim(),
          subnet_id: ip1.subnet_id.trim(),
          ip: ip1.ip.trim(),
        },
        {
          az: ip2.az.trim(),
          subnet_id: ip2.subnet_id.trim(),
          ip: ip2.ip.trim(),
        },
      ],
    });
  };

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<ResolverEndpointOut>[]
  >(
    () => [
      {
        id: "name",
        header: "Name",
        isRowHeader: true,
        sortingField: "name",
        cell: (item) => <Box variant="strong">{item.name}</Box>,
      },
      {
        id: "id",
        header: "Endpoint ID",
        sortingField: "id",
        cell: (item) => item.id,
      },
      {
        id: "direction",
        header: "Direction",
        sortingField: "direction",
        cell: (item) => item.direction,
      },
      {
        id: "vpc_id",
        header: "VPC ID",
        sortingField: "vpc_id",
        cell: (item) => item.vpc_id,
      },
      {
        id: "region",
        header: "Region",
        sortingField: "region",
        cell: (item) => item.region,
      },
      {
        id: "ip_addresses",
        header: "IP addresses",
        cell: (item) =>
          item.ip_addresses.length > 0 ? (
            <SpaceBetween size="xxxs">
              {item.ip_addresses.map((addr, index) => (
                <Box
                  key={`${addr.subnet_id}-${addr.ip}-${index}`}
                  variant="small"
                  color="text-body-secondary"
                >
                  {`${addr.az}: ${addr.ip} (${addr.subnet_id})`}
                </Box>
              ))}
            </SpaceBetween>
          ) : (
            "-"
          ),
      },
      {
        id: "status",
        header: "Status",
        sortingField: "status",
        cell: (item) => (
          <StatusIndicator type={getEndpointStatusType(item.status)}>
            {item.status}
          </StatusIndicator>
        ),
      },
    ],
    []
  );

  const emptyState = useMemo(() => {
    if (endpointsQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading outbound endpoints" // UNVERIFIED-UI
            action={
              <Button onClick={() => void endpointsQuery.refetch()}>
                Retry
              </Button>
            }
          >
            {endpointsQuery.error instanceof ApiError
              ? endpointsQuery.error.message
              : "Unable to load outbound endpoints."}
          </Alert>
        </Box>
      );
    }

    if (filterProps.filteringText.trim().length > 0) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching outbound endpoints</Box>
            <Box variant="p" color="text-body-secondary">
              No outbound endpoints match &ldquo;{filterProps.filteringText}
              &rdquo;.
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
          <Box variant="strong">No outbound endpoints</Box>
          <Box variant="p" color="text-body-secondary">
            Create an outbound endpoint to forward DNS queries from your VPCs to
            on-premises DNS resolvers.
          </Box>
          <Button variant="primary" onClick={openCreateModal}>
            Create outbound endpoint
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [actions, endpointsQuery, filterProps.filteringText, openCreateModal]);

  return (
    <>
      <Table
        {...collectionProps}
        variant="full-page"
        stickyHeader
        wrapLines
        selectionType="single"
        trackBy="id"
        items={items}
        columnDefinitions={columnDefinitions}
        loading={endpointsQuery.isLoading}
        loadingText="Loading outbound endpoints"
        selectedItems={selectedEndpoint ? [selectedEndpoint] : []}
        onSelectionChange={({ detail }) => {
          setSelectedId(detail.selectedItems[0]?.id ?? null);
        }}
        empty={emptyState}
        ariaLabels={{
          selectionGroupLabel: "Outbound endpoint selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Outbound endpoints",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              endpointsQuery.data ? `(${allEndpoints.length})` : undefined
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={!selectedEndpoint}
                  onClick={() => {
                    if (selectedEndpoint) {
                      setDeleteTarget(selectedEndpoint);
                    }
                  }}
                >
                  Delete
                </Button>
                <Button variant="primary" onClick={openCreateModal}>
                  Create outbound endpoint
                </Button>
              </SpaceBetween>
            }
          >
            Outbound endpoints
          </Header>
        }
        filter={
          <SpaceBetween size="s">
            {endpointsQuery.isError && allEndpoints.length > 0 && (
              <Alert
                type="error"
                action={
                  <Button onClick={() => void endpointsQuery.refetch()}>
                    Retry
                  </Button>
                }
              >
                {endpointsQuery.error instanceof ApiError
                  ? endpointsQuery.error.message
                  : "Unable to refresh outbound endpoints."}
              </Alert>
            )}
            <TextFilter
              ref={filterRef}
              {...filterProps}
              filteringAriaLabel="Filter outbound endpoints"
              filteringPlaceholder="Find outbound endpoints" // UNVERIFIED-UI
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
              paginationLabel: "Outbound endpoints pagination",
              pageLabel: (pageNumber) => `Page ${pageNumber}`,
            }}
          />
        }
      />

      <Modal
        visible={createOpen}
        size="large"
        onDismiss={() => {
          if (!createMutation.isPending) {
            setCreateOpen(false);
          }
        }}
        header="Create outbound endpoint" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setCreateOpen(false)}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateSubmit}
                loading={createMutation.isPending}
              >
                Create outbound endpoint
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {submitError && (
            <Alert type="error" header="Unable to create outbound endpoint">
              {submitError}
            </Alert>
          )}

          <FormField label="Endpoint name" errorText={nameError}>
            <Input
              value={name}
              onChange={({ detail }) => {
                setName(detail.value);
                setNameError(undefined);
              }}
              placeholder="corp-outbound-us-east-1"
              disabled={createMutation.isPending}
            />
          </FormField>

          <ColumnLayout columns={2}>
            <FormField label="VPC" errorText={vpcError}>
              <Select
                selectedOption={selectedVpcOption}
                onChange={({ detail }) => {
                  if (detail.selectedOption.value) {
                    handleVpcChange(detail.selectedOption.value);
                  }
                }}
                options={vpcOptions}
                placeholder="Select a VPC"
                loadingText="Loading VPCs"
                statusType={
                  vpcsQuery.isLoading
                    ? "loading"
                    : vpcsQuery.isError
                      ? "error"
                      : "finished"
                }
                disabled={createMutation.isPending}
              />
            </FormField>

            <FormField label="Region" errorText={regionError}>
              <Input
                value={effectiveRegion}
                onChange={({ detail }) => {
                  setRegionOverride(detail.value);
                  setRegionError(undefined);
                }}
                placeholder="us-east-1"
                disabled={createMutation.isPending}
              />
            </FormField>
          </ColumnLayout>

          <Container header={<Header variant="h3">IP address 1</Header>}>
            <ColumnLayout columns={3}>
              <FormField label="Availability Zone" errorText={ip1Errors.az}>
                <Input
                  value={ip1.az}
                  onChange={({ detail }) => {
                    setIp1((prev) => ({ ...prev, az: detail.value }));
                    setIp1Errors((prev) => ({ ...prev, az: undefined }));
                  }}
                  placeholder="us-east-1a"
                  disabled={createMutation.isPending}
                />
              </FormField>
              <FormField label="Subnet ID" errorText={ip1Errors.subnet_id}>
                <Input
                  value={ip1.subnet_id}
                  onChange={({ detail }) => {
                    setIp1((prev) => ({ ...prev, subnet_id: detail.value }));
                    setIp1Errors((prev) => ({
                      ...prev,
                      subnet_id: undefined,
                    }));
                  }}
                  placeholder="subnet-0111a"
                  disabled={createMutation.isPending}
                />
              </FormField>
              <FormField label="IP address" errorText={ip1Errors.ip}>
                <Input
                  value={ip1.ip}
                  onChange={({ detail }) => {
                    setIp1((prev) => ({ ...prev, ip: detail.value }));
                    setIp1Errors((prev) => ({ ...prev, ip: undefined }));
                  }}
                  placeholder="10.0.1.20"
                  disabled={createMutation.isPending}
                />
              </FormField>
            </ColumnLayout>
          </Container>

          <Container header={<Header variant="h3">IP address 2</Header>}>
            <ColumnLayout columns={3}>
              <FormField label="Availability Zone" errorText={ip2Errors.az}>
                <Input
                  value={ip2.az}
                  onChange={({ detail }) => {
                    setIp2((prev) => ({ ...prev, az: detail.value }));
                    setIp2Errors((prev) => ({ ...prev, az: undefined }));
                  }}
                  placeholder="us-east-1b"
                  disabled={createMutation.isPending}
                />
              </FormField>
              <FormField label="Subnet ID" errorText={ip2Errors.subnet_id}>
                <Input
                  value={ip2.subnet_id}
                  onChange={({ detail }) => {
                    setIp2((prev) => ({ ...prev, subnet_id: detail.value }));
                    setIp2Errors((prev) => ({
                      ...prev,
                      subnet_id: undefined,
                    }));
                  }}
                  placeholder="subnet-0111b"
                  disabled={createMutation.isPending}
                />
              </FormField>
              <FormField label="IP address" errorText={ip2Errors.ip}>
                <Input
                  value={ip2.ip}
                  onChange={({ detail }) => {
                    setIp2((prev) => ({ ...prev, ip: detail.value }));
                    setIp2Errors((prev) => ({ ...prev, ip: undefined }));
                  }}
                  placeholder="10.0.2.20"
                  disabled={createMutation.isPending}
                />
              </FormField>
            </ColumnLayout>
          </Container>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={deleteTarget !== null}
        onDismiss={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
        header="Delete outbound endpoint" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={deleteMutation.isPending}
                onClick={() => {
                  if (deleteTarget) {
                    deleteMutation.mutate(deleteTarget.id);
                  }
                }}
              >
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Alert type="warning">
            Deleting an outbound endpoint prevents forwarding rules that use it
            from sending queries to your network.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete outbound endpoint{" "}
            <strong>{deleteTarget?.name}</strong> ({deleteTarget?.id})?
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}
