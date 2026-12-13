"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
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
  createPolicyRecord,
  deletePolicyRecord,
  listPolicyRecords,
  listTrafficPolicies,
  type TrafficPolicyInstanceCreate,
  type TrafficPolicyInstanceOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";
import { listHostedZones } from "@/lib/zones-api";

type SortField =
  | "name"
  | "record_type"
  | "hosted_zone_name"
  | "traffic_policy_name"
  | "traffic_policy_version"
  | "ttl";

const PAGE_SIZE = 10;

const RECORD_TYPE_OPTIONS: SelectProps.Option[] = [
  { value: "A", label: "A" },
  { value: "AAAA", label: "AAAA" },
  { value: "CNAME", label: "CNAME" },
  { value: "TXT", label: "TXT" },
  { value: "MX", label: "MX" },
  { value: "SRV", label: "SRV" },
  { value: "PTR", label: "PTR" },
  { value: "CAA", label: "CAA" },
];

interface PolicyRecordFieldErrors {
  hosted_zone_id?: string;
  name?: string;
  traffic_policy_id?: string;
  ttl?: string;
}

export default function PolicyRecordsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const filterRef = useRef<TextFilterProps.Ref>(null);

  const [filteringText, setFilteringText] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDescending, setSortDescending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [hostedZoneId, setHostedZoneId] = useState<string | null>(null);
  const [subdomainName, setSubdomainName] = useState("");
  const [recordType, setRecordType] = useState("A");
  const [trafficPolicyId, setTrafficPolicyId] = useState<string | null>(null);
  const [ttl, setTtl] = useState("300");
  const [fieldErrors, setFieldErrors] = useState<PolicyRecordFieldErrors>({});
  const [createError, setCreateError] = useState<string | undefined>();

  // Delete modal state
  const [deleteTarget, setDeleteTarget] =
    useState<TrafficPolicyInstanceOut | null>(null);

  const policyRecordsQuery = useQuery({
    queryKey: ["policy-records"],
    queryFn: listPolicyRecords,
  });

  const zonesQuery = useQuery({
    queryKey: ["hostedzones", "policy-record-options"],
    queryFn: () => listHostedZones({}),
  });

  const policiesQuery = useQuery({
    queryKey: ["traffic-policies"],
    queryFn: listTrafficPolicies,
  });

  const zones = useMemo(
    () => zonesQuery.data?.items ?? [],
    [zonesQuery.data?.items],
  );
  const policies = useMemo(
    () => policiesQuery.data ?? [],
    [policiesQuery.data],
  );

  const openCreateModal = useCallback(() => {
    setHostedZoneId(zones[0]?.id ?? null);
    setSubdomainName("");
    setRecordType("A");
    setTrafficPolicyId(policies[0]?.id ?? null);
    setTtl("300");
    setFieldErrors({});
    setCreateError(undefined);
    setCreateOpen(true);
  }, [policies, zones]);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: openCreateModal,
  });

  const createMutation = useMutation({
    mutationFn: (payload: TrafficPolicyInstanceCreate) =>
      createPolicyRecord(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["policy-records"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Created policy record ${created.name}.`, // UNVERIFIED-UI
      });
      setCreateOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const nextErrors: PolicyRecordFieldErrors = {};
        let mapped = false;
        for (const f of err.fields ?? []) {
          if (
            f.field === "hosted_zone_id" ||
            f.field === "name" ||
            f.field === "traffic_policy_id" ||
            f.field === "ttl"
          ) {
            nextErrors[f.field] = f.message;
            mapped = true;
          }
        }
        setFieldErrors(nextErrors);
        setCreateError(mapped ? undefined : err.message);
      } else {
        setCreateError("Failed to create policy record.");
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePolicyRecord(id),
    onSuccess: () => {
      const deletedName = deleteTarget?.name ?? "";
      void queryClient.invalidateQueries({ queryKey: ["policy-records"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSelectedId(null);
      setDeleteTarget(null);
      addFlash({
        type: "success",
        content: `Deleted policy record ${deletedName}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to delete policy record",
        content:
          err instanceof ApiError
            ? err.message
            : "Unable to delete policy record.",
      });
      setDeleteTarget(null);
    },
  });

  const zoneOptions = useMemo<SelectProps.Option[]>(
    () =>
      zones.map((z) => ({
        value: z.id,
        label: z.name,
        description: `${z.id} (${z.is_private ? "Private" : "Public"})`,
      })),
    [zones],
  );

  const policyOptions = useMemo<SelectProps.Option[]>(
    () =>
      policies.map((tp) => ({
        value: tp.id,
        label: tp.name,
        description: `Version ${tp.latest_version}${tp.comment ? ` - ${tp.comment}` : ""}`,
      })),
    [policies],
  );

  const selectedZoneOption = useMemo(
    () => zoneOptions.find((opt) => opt.value === hostedZoneId) ?? null,
    [hostedZoneId, zoneOptions],
  );

  const selectedPolicyOption = useMemo(
    () => policyOptions.find((opt) => opt.value === trafficPolicyId) ?? null,
    [policyOptions, trafficPolicyId],
  );

  const selectedPolicyObj = useMemo(
    () => policies.find((tp) => tp.id === trafficPolicyId) ?? null,
    [policies, trafficPolicyId],
  );

  const selectedZoneObj = useMemo(
    () => zones.find((z) => z.id === hostedZoneId) ?? null,
    [hostedZoneId, zones],
  );

  const allItems = useMemo(
    () => policyRecordsQuery.data ?? [],
    [policyRecordsQuery.data],
  );

  const filteredAndSortedItems = useMemo(() => {
    const q = filteringText.trim().toLowerCase();
    const filtered = q
      ? allItems.filter((item) =>
          [
            item.name,
            item.record_type,
            item.hosted_zone_name,
            item.hosted_zone_id,
            item.traffic_policy_name,
            item.state,
          ]
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : allItems;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (
        sortField === "traffic_policy_version" ||
        sortField === "ttl"
      ) {
        cmp = a[sortField] - b[sortField];
      } else {
        cmp = String(a[sortField]).localeCompare(String(b[sortField]));
      }
      return sortDescending ? -cmp : cmp;
    });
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
    TableProps.ColumnDefinition<TrafficPolicyInstanceOut>[]
  >(
    () => [
      {
        id: "name",
        header: "DNS name",
        sortingField: "name",
        isRowHeader: true,
        cell: (item) => item.name,
      },
      {
        id: "record_type",
        header: "Type",
        sortingField: "record_type",
        cell: (item) => item.record_type,
      },
      {
        id: "hosted_zone_name",
        header: "Hosted zone",
        sortingField: "hosted_zone_name",
        cell: (item) => (
          <Link
            href={`/route53/v2/hostedzones/${item.hosted_zone_id}`}
            onFollow={(event) => {
              event.preventDefault();
              router.push(`/route53/v2/hostedzones/${item.hosted_zone_id}`);
            }}
          >
            {item.hosted_zone_name}
          </Link>
        ),
      },
      {
        id: "traffic_policy_name",
        header: "Traffic policy",
        sortingField: "traffic_policy_name",
        cell: (item) => item.traffic_policy_name,
      },
      {
        id: "traffic_policy_version",
        header: "Version",
        sortingField: "traffic_policy_version",
        cell: (item) => `v${item.traffic_policy_version}`,
      },
      {
        id: "ttl",
        header: "TTL",
        sortingField: "ttl",
        cell: (item) => item.ttl,
      },
      {
        id: "state",
        header: "State",
        cell: (item) => (
          <StatusIndicator
            type={item.state === "Applied" ? "success" : "in-progress"}
          >
            {item.state}
          </StatusIndicator>
        ),
      },
    ],
    [router],
  );

  const handleCreateSubmit = () => {
    const nextErrors: PolicyRecordFieldErrors = {};

    if (!hostedZoneId) {
      nextErrors.hosted_zone_id = "Select a hosted zone.";
    }

    if (!trafficPolicyId) {
      nextErrors.traffic_policy_id = "Select a traffic policy.";
    }

    if (subdomainName.length > 255) {
      nextErrors.name = "Record name must be 255 characters or fewer.";
    }

    const parsedTtl = Number(ttl);
    if (!Number.isInteger(parsedTtl) || parsedTtl < 0 || parsedTtl > 2147483647) {
      nextErrors.ttl = "TTL must be an integer of 0 or greater.";
    }

    if (
      Object.keys(nextErrors).length > 0 ||
      !hostedZoneId ||
      !trafficPolicyId
    ) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setCreateError(undefined);
    createMutation.mutate({
      hosted_zone_id: hostedZoneId,
      name: subdomainName.trim(),
      record_type: recordType,
      traffic_policy_id: trafficPolicyId,
      traffic_policy_version: selectedPolicyObj?.latest_version ?? 1,
      ttl: parsedTtl,
    });
  };

  const emptyState = useMemo(() => {
    if (policyRecordsQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading policy records"
            action={
              <Button onClick={() => void policyRecordsQuery.refetch()}>
                Retry
              </Button>
            }
          >
            {policyRecordsQuery.error instanceof ApiError
              ? policyRecordsQuery.error.message
              : "Unable to load policy records."}
          </Alert>
        </Box>
      );
    }

    if (filteringText.trim()) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching policy records</Box>
            <Box variant="p" color="text-body-secondary">
              No policy records match your filter text.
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
          <Box variant="strong">No policy records</Box>
          <Box variant="p" color="text-body-secondary">
            Associate a traffic policy with a hosted zone and DNS name to create
            a policy record.
          </Box>
          <Button variant="primary" onClick={openCreateModal}>
            Create policy record
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [filteringText, openCreateModal, policyRecordsQuery]);

  return (
    <>
      <Table
        variant="full-page"
        stickyHeader
        selectionType="single"
        trackBy="id"
        items={pageItems}
        columnDefinitions={columnDefinitions}
        loading={policyRecordsQuery.isLoading}
        loadingText="Loading policy records"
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
          selectionGroupLabel: "Policy record selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Policy records",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              policyRecordsQuery.data
                ? `(${filteredAndSortedItems.length})`
                : undefined
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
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
                  Create policy record
                </Button>
              </SpaceBetween>
            }
          >
            Policy records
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
            filteringAriaLabel="Filter policy records"
            filteringPlaceholder="Find policy records" // UNVERIFIED-UI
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
        header="Create policy record"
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
                Create policy record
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
                label="Hosted zone"
                errorText={fieldErrors.hosted_zone_id}
              >
                <Select
                  selectedOption={selectedZoneOption}
                  onChange={({ detail }) => {
                    setHostedZoneId(detail.selectedOption.value ?? null);
                    setFieldErrors((prev) => ({
                      ...prev,
                      hosted_zone_id: undefined,
                    }));
                  }}
                  options={zoneOptions}
                  placeholder="Select a hosted zone"
                  statusType={zonesQuery.isLoading ? "loading" : "finished"}
                  loadingText="Loading hosted zones"
                  empty="No hosted zones available"
                />
              </FormField>

              <FormField
                label="Record name (subdomain) - optional"
                description={
                  selectedZoneObj
                    ? `Leave blank for zone apex (${selectedZoneObj.name}), or enter a subdomain such as api.${selectedZoneObj.name}`
                    : "Leave blank for zone apex or enter a subdomain." // UNVERIFIED-UI
                }
                errorText={fieldErrors.name}
              >
                <Input
                  value={subdomainName}
                  onChange={({ detail }) => {
                    setSubdomainName(detail.value);
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  placeholder="api"
                />
              </FormField>

              <ColumnLayout columns={2}>
                <FormField label="Record type">
                  <Select
                    selectedOption={
                      RECORD_TYPE_OPTIONS.find(
                        (opt) => opt.value === recordType,
                      ) ?? RECORD_TYPE_OPTIONS[0]
                    }
                    onChange={({ detail }) => {
                      if (detail.selectedOption.value) {
                        setRecordType(detail.selectedOption.value);
                      }
                    }}
                    options={RECORD_TYPE_OPTIONS}
                  />
                </FormField>

                <FormField
                  label="TTL (seconds)"
                  errorText={fieldErrors.ttl}
                >
                  <Input
                    type="number"
                    value={ttl}
                    onChange={({ detail }) => {
                      setTtl(detail.value);
                      setFieldErrors((prev) => ({ ...prev, ttl: undefined }));
                    }}
                  />
                </FormField>
              </ColumnLayout>

              <FormField
                label="Traffic policy"
                errorText={fieldErrors.traffic_policy_id}
              >
                <Select
                  selectedOption={selectedPolicyOption}
                  onChange={({ detail }) => {
                    setTrafficPolicyId(detail.selectedOption.value ?? null);
                    setFieldErrors((prev) => ({
                      ...prev,
                      traffic_policy_id: undefined,
                    }));
                  }}
                  options={policyOptions}
                  placeholder="Select a traffic policy"
                  statusType={policiesQuery.isLoading ? "loading" : "finished"}
                  loadingText="Loading traffic policies"
                  empty="No traffic policies available"
                />
              </FormField>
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
        header="Delete policy record"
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
            Deleting a policy record removes traffic policy routing for this DNS
            name.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete policy record{" "}
            <strong>{deleteTarget?.name}</strong> ({deleteTarget?.record_type})
            in hosted zone <strong>{deleteTarget?.hosted_zone_name}</strong>?
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}
