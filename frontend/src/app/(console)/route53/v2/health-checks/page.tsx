"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import { ApiError } from "@/lib/api";
import {
  createHealthCheck,
  deleteHealthCheck,
  listHealthChecks,
  patchHealthCheck,
  type HealthCheckCreate,
  type HealthCheckOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";

type HealthCheckType = HealthCheckCreate["type"];
type SortField = "name" | "status" | "type" | "request_interval" | "created_at";

const PAGE_SIZE = 10;

const TYPE_OPTIONS: SelectProps.Option[] = [
  { value: "HTTP", label: "HTTP" },
  { value: "HTTPS", label: "HTTPS" },
  { value: "TCP", label: "TCP" },
  { value: "CALCULATED", label: "CALCULATED" },
];

const INTERVAL_OPTIONS: SelectProps.Option[] = [
  { value: "10", label: "Fast (10 seconds)" },
  { value: "30", label: "Standard (30 seconds)" },
];

function defaultPortForType(type: HealthCheckType): string {
  switch (type) {
    case "HTTP":
      return "80";
    case "HTTPS":
    case "TCP":
      return "443";
    case "CALCULATED":
      return "";
  }
}

function formatEndpoint(hc: HealthCheckOut): string {
  const host = hc.domain_name || hc.ip_address;
  if (!host) {
    return hc.type === "CALCULATED" ? "Calculated" : "-";
  }
  const portPart =
    hc.port !== null && hc.port !== undefined ? `:${hc.port}` : "";
  const pathPart = hc.resource_path
    ? hc.resource_path.startsWith("/")
      ? hc.resource_path
      : `/${hc.resource_path}`
    : "";
  return `${host}${portPart}${pathPart}`;
}

function formatUtcTimestamp(iso: string): string {
  if (!iso) return "-";
  return `${iso.slice(0, 19).replace("T", " ")} UTC`;
}

interface HealthCheckFieldErrors {
  name?: string;
  ip_address?: string;
  domain_name?: string;
  port?: string;
  resource_path?: string;
  failure_threshold?: string;
}

export default function HealthChecksPage() {
  const queryClient = useQueryClient();
  const filterRef = useRef<TextFilterProps.Ref>(null);

  const [filteringText, setFilteringText] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDescending, setSortDescending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [hcType, setHcType] = useState<HealthCheckType>("HTTPS");
  const [ipAddress, setIpAddress] = useState("");
  const [domainName, setDomainName] = useState("");
  const [port, setPort] = useState("443");
  const [resourcePath, setResourcePath] = useState("/");
  const [requestInterval, setRequestInterval] = useState("30");
  const [failureThreshold, setFailureThreshold] = useState("3");
  const [fieldErrors, setFieldErrors] = useState<HealthCheckFieldErrors>({});
  const [createError, setCreateError] = useState<string | undefined>();

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<HealthCheckOut | null>(null);

  const openCreateModal = useCallback(() => {
    setName("");
    setHcType("HTTPS");
    setIpAddress("");
    setDomainName("");
    setPort("443");
    setResourcePath("/");
    setRequestInterval("30");
    setFailureThreshold("3");
    setFieldErrors({});
    setCreateError(undefined);
    setCreateOpen(true);
  }, []);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: openCreateModal,
  });

  const healthChecksQuery = useQuery({
    queryKey: ["health-checks"],
    queryFn: listHealthChecks,
  });

  const createMutation = useMutation({
    mutationFn: (payload: HealthCheckCreate) => createHealthCheck(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["health-checks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Created health check ${created.name}.`, // UNVERIFIED-UI
      });
      setCreateOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const nextErrors: HealthCheckFieldErrors = {};
        let mapped = false;
        for (const f of err.fields ?? []) {
          if (
            f.field === "name" ||
            f.field === "ip_address" ||
            f.field === "domain_name" ||
            f.field === "port" ||
            f.field === "resource_path" ||
            f.field === "failure_threshold"
          ) {
            nextErrors[f.field] = f.message;
            mapped = true;
          }
        }
        setFieldErrors(nextErrors);
        setCreateError(mapped ? undefined : err.message);
      } else {
        setCreateError("Failed to create health check.");
      }
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (hc: HealthCheckOut) =>
      patchHealthCheck(hc.id, {
        status: hc.status === "Healthy" ? "Unhealthy" : "Healthy",
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["health-checks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Health check ${updated.name} status updated to ${updated.status}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to update health check status",
        content:
          err instanceof ApiError
            ? err.message
            : "Unable to toggle health check status.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteHealthCheck(id),
    onSuccess: () => {
      const deletedName = deleteTarget?.name ?? "";
      void queryClient.invalidateQueries({ queryKey: ["health-checks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSelectedId(null);
      setDeleteTarget(null);
      addFlash({
        type: "success",
        content: `Deleted health check ${deletedName}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to delete health check",
        content:
          err instanceof ApiError
            ? err.message
            : "Unable to delete health check.",
      });
      setDeleteTarget(null);
    },
  });

  const allItems = useMemo(
    () => healthChecksQuery.data ?? [],
    [healthChecksQuery.data],
  );

  const filteredAndSortedItems = useMemo(() => {
    const q = filteringText.trim().toLowerCase();
    const filtered = q
      ? allItems.filter((hc) =>
          [
            hc.name,
            hc.id,
            hc.type,
            hc.status,
            hc.domain_name ?? "",
            hc.ip_address ?? "",
            hc.resource_path ?? "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : allItems;

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "request_interval") {
        cmp = a.request_interval - b.request_interval;
      } else {
        cmp = String(a[sortField]).localeCompare(String(b[sortField]));
      }
      return sortDescending ? -cmp : cmp;
    });

    return sorted;
  }, [allItems, filteringText, sortDescending, sortField]);

  const pagesCount = Math.max(
    1,
    Math.ceil(filteredAndSortedItems.length / PAGE_SIZE),
  );
  const safePage = Math.min(currentPage, pagesCount);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredAndSortedItems.slice(start, start + PAGE_SIZE);
  }, [filteredAndSortedItems, safePage]);

  const selectedItem = useMemo(
    () => allItems.find((item) => item.id === selectedId) ?? null,
    [allItems, selectedId],
  );

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<HealthCheckOut>[]
  >(
    () => [
      {
        id: "name",
        header: "Name",
        sortingField: "name",
        isRowHeader: true,
        cell: (hc) => hc.name,
      },
      {
        id: "id",
        header: "Health check ID",
        cell: (hc) => hc.id,
      },
      {
        id: "status",
        header: "Status",
        sortingField: "status",
        cell: (hc) => (
          <StatusIndicator
            type={hc.status === "Healthy" ? "success" : "error"}
          >
            {hc.status}
          </StatusIndicator>
        ),
      },
      {
        id: "type",
        header: "Type",
        sortingField: "type",
        cell: (hc) => hc.type,
      },
      {
        id: "endpoint",
        header: "Endpoint",
        cell: (hc) => formatEndpoint(hc),
      },
      {
        id: "request_interval",
        header: "Interval",
        sortingField: "request_interval",
        cell: (hc) => `${hc.request_interval} s`,
      },
      {
        id: "failure_threshold",
        header: "Failure threshold",
        cell: (hc) => hc.failure_threshold,
      },
      {
        id: "created_at",
        header: "Created",
        sortingField: "created_at",
        cell: (hc) => formatUtcTimestamp(hc.created_at),
      },
    ],
    [],
  );

  const handleTypeChange = (nextType: HealthCheckType) => {
    const prevDefault = defaultPortForType(hcType);
    setHcType(nextType);
    if (port.trim() === "" || port.trim() === prevDefault) {
      setPort(defaultPortForType(nextType));
    }
    if (nextType === "TCP" || nextType === "CALCULATED") {
      if (resourcePath === "/") {
        setResourcePath("");
      }
    } else if (!resourcePath) {
      setResourcePath("/");
    }
  };

  const handleCreateSubmit = () => {
    const nextErrors: HealthCheckFieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = "Name is required.";
    } else if (trimmedName.length > 128) {
      nextErrors.name = "Name must be 128 characters or fewer.";
    }

    let parsedPort: number | null = null;
    if (port.trim() !== "") {
      const p = Number(port);
      if (!Number.isInteger(p) || p < 1 || p > 65535) {
        nextErrors.port = "Port must be an integer between 1 and 65535.";
      } else {
        parsedPort = p;
      }
    }

    const parsedThreshold = Number(failureThreshold);
    if (
      !Number.isInteger(parsedThreshold) ||
      parsedThreshold < 1 ||
      parsedThreshold > 10
    ) {
      nextErrors.failure_threshold =
        "Failure threshold must be an integer between 1 and 10.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setCreateError(undefined);
    createMutation.mutate({
      name: trimmedName,
      type: hcType,
      ip_address: ipAddress.trim() || null,
      domain_name: domainName.trim() || null,
      port: parsedPort,
      resource_path: resourcePath.trim() || null,
      request_interval: Number(requestInterval),
      failure_threshold: parsedThreshold,
    });
  };

  const emptyState = useMemo(() => {
    if (healthChecksQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading health checks"
            action={
              <Button onClick={() => void healthChecksQuery.refetch()}>
                Retry
              </Button>
            }
          >
            {healthChecksQuery.error instanceof ApiError
              ? healthChecksQuery.error.message
              : "Unable to load health checks."}
          </Alert>
        </Box>
      );
    }

    if (filteringText.trim()) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching health checks</Box>
            <Box variant="p" color="text-body-secondary">
              No health checks match your filter text.
            </Box>
            <Button
              onClick={() => {
                setFilteringText("");
                setCurrentPage(1);
              }}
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
          <Box variant="strong">No health checks</Box>
          <Box variant="p" color="text-body-secondary">
            Create a health check to monitor endpoints and enable DNS failover.
          </Box>
          <Button variant="primary" onClick={openCreateModal}>
            Create health check
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [filteringText, healthChecksQuery, openCreateModal]);

  return (
    <>
      <Table
        variant="full-page"
        stickyHeader
        selectionType="single"
        trackBy="id"
        items={pageItems}
        columnDefinitions={columnDefinitions}
        loading={healthChecksQuery.isLoading}
        loadingText="Loading health checks"
        selectedItems={selectedItem ? [selectedItem] : []}
        onSelectionChange={({ detail }) => {
          setSelectedId(detail.selectedItems[0]?.id ?? null);
        }}
        sortingColumn={{ sortingField: sortField }}
        sortingDescending={sortDescending}
        onSortingChange={({ detail }) => {
          const field = detail.sortingColumn.sortingField as
            | SortField
            | undefined;
          if (!field) return;
          setSortField(field);
          setSortDescending(Boolean(detail.isDescending));
        }}
        empty={emptyState}
        ariaLabels={{
          selectionGroupLabel: "Health check selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Health checks",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              healthChecksQuery.data
                ? `(${filteredAndSortedItems.length})`
                : undefined
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={!selectedItem || toggleMutation.isPending}
                  loading={toggleMutation.isPending}
                  onClick={() => {
                    if (selectedItem) {
                      toggleMutation.mutate(selectedItem);
                    }
                  }}
                >
                  Toggle status
                </Button>
                <Button
                  disabled={!selectedItem}
                  onClick={() => {
                    if (selectedItem) {
                      setDeleteTarget(selectedItem);
                    }
                  }}
                >
                  Delete
                </Button>
                <Button variant="primary" onClick={openCreateModal}>
                  Create health check
                </Button>
              </SpaceBetween>
            }
          >
            Health checks
          </Header>
        }
        filter={
          <TextFilter
            ref={filterRef}
            filteringText={filteringText}
            onChange={({ detail }) => {
              setFilteringText(detail.filteringText);
              setCurrentPage(1);
            }}
            filteringAriaLabel="Filter health checks"
            filteringPlaceholder="Find health checks" // UNVERIFIED-UI
            filteringClearAriaLabel="Clear filter"
            countText={
              filteringText.trim()
                ? `${filteredAndSortedItems.length} ${
                    filteredAndSortedItems.length === 1 ? "match" : "matches"
                  }`
                : undefined
            }
          />
        }
        pagination={
          <Pagination
            currentPageIndex={safePage}
            pagesCount={pagesCount}
            onChange={({ detail }) => setCurrentPage(detail.currentPageIndex)}
            ariaLabels={{
              nextPageLabel: "Next page",
              previousPageLabel: "Previous page",
              pageLabel: (pageNumber) => `Page ${pageNumber}`,
            }}
          />
        }
      />

      <Modal
        visible={createOpen}
        onDismiss={() => {
          if (!createMutation.isPending) {
            setCreateOpen(false);
          }
        }}
        size="medium"
        closeAriaLabel="Close modal"
        header="Create health check"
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
                Create health check
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleCreateSubmit();
          }}
        >
          <Form errorText={createError}>
            <SpaceBetween size="m">
              <FormField
                label="Name"
                constraintText="Maximum 128 characters."
                errorText={fieldErrors.name}
              >
                <Input
                  value={name}
                  onChange={({ detail }) => {
                    setName(detail.value);
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  placeholder="api-prod-https"
                />
              </FormField>

              <ColumnLayout columns={2}>
                <FormField label="Protocol / Type">
                  <Select
                    selectedOption={
                      TYPE_OPTIONS.find((opt) => opt.value === hcType) ??
                      TYPE_OPTIONS[1]
                    }
                    onChange={({ detail }) => {
                      const next = detail.selectedOption.value as
                        | HealthCheckType
                        | undefined;
                      if (next) {
                        handleTypeChange(next);
                      }
                    }}
                    options={TYPE_OPTIONS}
                  />
                </FormField>

                <FormField
                  label="Port - optional"
                  errorText={fieldErrors.port}
                >
                  <Input
                    type="number"
                    value={port}
                    onChange={({ detail }) => {
                      setPort(detail.value);
                      setFieldErrors((prev) => ({ ...prev, port: undefined }));
                    }}
                    placeholder="443"
                  />
                </FormField>
              </ColumnLayout>

              <ColumnLayout columns={2}>
                <FormField
                  label="IP address - optional"
                  errorText={fieldErrors.ip_address}
                >
                  <Input
                    value={ipAddress}
                    onChange={({ detail }) => {
                      setIpAddress(detail.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        ip_address: undefined,
                      }));
                    }}
                    placeholder="192.0.2.10"
                  />
                </FormField>

                <FormField
                  label="Domain name - optional"
                  errorText={fieldErrors.domain_name}
                >
                  <Input
                    value={domainName}
                    onChange={({ detail }) => {
                      setDomainName(detail.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        domain_name: undefined,
                      }));
                    }}
                    placeholder="api.example.com"
                  />
                </FormField>
              </ColumnLayout>

              <FormField
                label="Resource path - optional"
                description="Path requested for HTTP/HTTPS health checks." // UNVERIFIED-UI
                errorText={fieldErrors.resource_path}
              >
                <Input
                  value={resourcePath}
                  onChange={({ detail }) => {
                    setResourcePath(detail.value);
                    setFieldErrors((prev) => ({
                      ...prev,
                      resource_path: undefined,
                    }));
                  }}
                  placeholder="/health"
                />
              </FormField>

              <ColumnLayout columns={2}>
                <FormField label="Request interval">
                  <Select
                    selectedOption={
                      INTERVAL_OPTIONS.find(
                        (opt) => opt.value === requestInterval,
                      ) ?? INTERVAL_OPTIONS[1]
                    }
                    onChange={({ detail }) => {
                      if (detail.selectedOption.value) {
                        setRequestInterval(detail.selectedOption.value);
                      }
                    }}
                    options={INTERVAL_OPTIONS}
                  />
                </FormField>

                <FormField
                  label="Failure threshold"
                  constraintText="1 to 10 consecutive failures."
                  errorText={fieldErrors.failure_threshold}
                >
                  <Input
                    type="number"
                    value={failureThreshold}
                    onChange={({ detail }) => {
                      setFailureThreshold(detail.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        failure_threshold: undefined,
                      }));
                    }}
                  />
                </FormField>
              </ColumnLayout>
            </SpaceBetween>
          </Form>
        </form>
      </Modal>

      <Modal
        visible={deleteTarget !== null}
        onDismiss={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
        closeAriaLabel="Close modal"
        header="Delete health check"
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
            Deleting a health check removes it from DNS failover monitoring.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete health check{" "}
            <strong>{deleteTarget?.name}</strong> ({deleteTarget?.id})?
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}
