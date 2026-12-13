"use client";

import { useMemo, useRef, useState } from "react";
import { useCollection } from "@cloudscape-design/collection-hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator, {
  type StatusIndicatorProps,
} from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import Toggle from "@cloudscape-design/components/toggle";
import { ApiError } from "@/lib/api";
import {
  listRegisteredDomains,
  patchRegisteredDomain,
  registerDomain,
  type RegisteredDomainCreate,
  type RegisteredDomainOut,
  type RegisteredDomainPatch,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";

const PAGE_SIZE = 10;

function formatUtcDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function getDomainStatusType(status: string): StatusIndicatorProps.Type {
  if (status === "Active") return "success";
  if (status === "ExpiringSoon") return "warning";
  return "info";
}

function validateDomainName(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Domain name is required.";
  }
  const withoutDot = trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
  if (!withoutDot || withoutDot.includes("*")) {
    return "Enter a valid domain name (for example, example.com).";
  }
  if (withoutDot.length > 253) {
    return "Domain name must be 253 characters or fewer.";
  }
  const labels = withoutDot.split(".");
  if (labels.length < 2) {
    return "Enter a domain name with a top-level domain (for example, example.com).";
  }
  const labelPattern = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,61}[A-Za-z0-9])?$/;
  for (const label of labels) {
    if (!label || label.length > 63 || !labelPattern.test(label)) {
      return "Each domain label must use 1-63 letters, numbers, underscores, or hyphens.";
    }
  }
  return undefined;
}

export default function RegisteredDomainsPage() {
  const queryClient = useQueryClient();
  const filterRef = useRef<TextFilterProps.Ref>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [domainName, setDomainName] = useState("");
  const [autoRenew, setAutoRenew] = useState(true);
  const [transferLock, setTransferLock] = useState(true);
  const [domainNameError, setDomainNameError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | undefined>();

  const domainsQuery = useQuery({
    queryKey: ["domains", "registered"],
    queryFn: listRegisteredDomains,
  });

  const allDomains = domainsQuery.data ?? [];

  const {
    items,
    filteredItemsCount,
    collectionProps,
    filterProps,
    paginationProps,
    actions,
  } = useCollection(allDomains, {
    filtering: {
      filteringFunction: (item, filteringText) => {
        const needle = filteringText.trim().toLowerCase();
        if (!needle) return true;
        return (
          item.domain_name.toLowerCase().includes(needle) ||
          item.status.toLowerCase().includes(needle) ||
          item.registrar.toLowerCase().includes(needle) ||
          item.id.toLowerCase().includes(needle) ||
          item.name_servers.some((ns) => ns.toLowerCase().includes(needle))
        );
      },
    },
    pagination: { pageSize: PAGE_SIZE },
    sorting: {
      defaultState: {
        sortingColumn: { sortingField: "domain_name" },
      },
    },
  });

  const selectedDomain = useMemo(
    () => items.find((d) => d.id === selectedId) ?? null,
    [items, selectedId]
  );

  const openRegisterModal = () => {
    setDomainName("");
    setAutoRenew(true);
    setTransferLock(true);
    setDomainNameError(undefined);
    setSubmitError(undefined);
    setRegisterModalOpen(true);
  };

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: registerModalOpen ? undefined : openRegisterModal,
  });

  const registerMutation = useMutation({
    mutationFn: (payload: RegisteredDomainCreate) => registerDomain(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["domains", "registered"] });
      void queryClient.invalidateQueries({ queryKey: ["domains", "requests"] });
      addFlash({
        type: "success",
        content: `Successfully registered domain ${created.domain_name}`, // UNVERIFIED-UI
      });
      setSelectedId(created.id);
      setRegisterModalOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const fieldErr = err.fields?.find((f) => f.field === "domain_name");
        if (fieldErr) {
          setDomainNameError(fieldErr.message);
          setSubmitError(undefined);
        } else {
          setSubmitError(err.message);
        }
      } else {
        setSubmitError("Failed to register domain.");
      }
    },
  });

  const patchMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: RegisteredDomainPatch;
    }) => patchRegisteredDomain(id, payload),
    onSuccess: (updated, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["domains", "registered"] });
      const changes: string[] = [];
      if (variables.payload.auto_renew !== undefined) {
        changes.push(
          `auto-renew ${updated.auto_renew ? "enabled" : "disabled"}`
        );
      }
      if (variables.payload.transfer_lock !== undefined) {
        changes.push(
          `transfer lock ${updated.transfer_lock ? "locked" : "unlocked"}`
        );
      }
      addFlash({
        type: "success",
        content: `Updated ${updated.domain_name}${changes.length > 0 ? `: ${changes.join(", ")}` : ""}`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to update domain settings", // UNVERIFIED-UI
        content:
          err instanceof ApiError
            ? err.message
            : "Unable to update domain registration settings.",
      });
    },
  });

  const handleRegisterSubmit = () => {
    const err = validateDomainName(domainName);
    if (err) {
      setDomainNameError(err);
      return;
    }
    setDomainNameError(undefined);
    setSubmitError(undefined);
    registerMutation.mutate({
      domain_name: domainName.trim(),
      auto_renew: autoRenew,
      transfer_lock: transferLock,
    });
  };

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<RegisteredDomainOut>[]
  >(
    () => [
      {
        id: "domain_name",
        header: "Domain name",
        isRowHeader: true,
        sortingField: "domain_name",
        cell: (item) => <Box variant="strong">{item.domain_name}</Box>,
      },
      {
        id: "status",
        header: "Status",
        sortingField: "status",
        cell: (item) => (
          <StatusIndicator type={getDomainStatusType(item.status)}>
            {item.status}
          </StatusIndicator>
        ),
      },
      {
        id: "auto_renew",
        header: "Auto-renew",
        sortingField: "auto_renew",
        cell: (item) => (
          <Toggle
            checked={item.auto_renew}
            disabled={patchMutation.isPending}
            ariaLabel={`${item.auto_renew ? "Enabled" : "Disabled"} auto-renew for ${item.domain_name}`}
            onChange={({ detail }) =>
              patchMutation.mutate({
                id: item.id,
                payload: { auto_renew: detail.checked },
              })
            }
          >
            {item.auto_renew ? "Enabled" : "Disabled"}
          </Toggle>
        ),
      },
      {
        id: "transfer_lock",
        header: "Transfer lock",
        sortingField: "transfer_lock",
        cell: (item) => (
          <Toggle
            checked={item.transfer_lock}
            disabled={patchMutation.isPending}
            ariaLabel={`${item.transfer_lock ? "Locked" : "Unlocked"} transfer lock for ${item.domain_name}`}
            onChange={({ detail }) =>
              patchMutation.mutate({
                id: item.id,
                payload: { transfer_lock: detail.checked },
              })
            }
          >
            {item.transfer_lock ? "Locked" : "Unlocked"}
          </Toggle>
        ),
      },
      {
        id: "expires_at",
        header: "Expiration date",
        sortingField: "expires_at",
        cell: (item) => formatUtcDate(item.expires_at),
      },
      {
        id: "registrar",
        header: "Registrar",
        sortingField: "registrar",
        cell: (item) => item.registrar,
      },
      {
        id: "name_servers",
        header: "Name servers",
        cell: (item) =>
          item.name_servers.length > 0 ? (
            <SpaceBetween size="xxxs">
              {item.name_servers.map((ns) => (
                <Box key={ns} variant="small" color="text-body-secondary">
                  {ns}
                </Box>
              ))}
            </SpaceBetween>
          ) : (
            "-"
          ),
      },
    ],
    [patchMutation]
  );

  const emptyState = useMemo(() => {
    if (domainsQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading registered domains" // UNVERIFIED-UI
            action={
              <Button onClick={() => void domainsQuery.refetch()}>Retry</Button>
            }
          >
            {domainsQuery.error instanceof ApiError
              ? domainsQuery.error.message
              : "Unable to load registered domains."}
          </Alert>
        </Box>
      );
    }

    if (filterProps.filteringText.trim().length > 0) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching registered domains</Box>
            <Box variant="p" color="text-body-secondary">
              No domains match &ldquo;{filterProps.filteringText}&rdquo;.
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
          <Box variant="strong">No registered domains</Box>
          <Box variant="p" color="text-body-secondary">
            Register a domain name to manage renewal settings and name server
            delegations.
          </Box>
          <Button variant="primary" onClick={openRegisterModal}>
            Register domain
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [actions, domainsQuery, filterProps.filteringText]);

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
        loading={domainsQuery.isLoading}
        loadingText="Loading registered domains"
        selectedItems={selectedDomain ? [selectedDomain] : []}
        onSelectionChange={({ detail }) => {
          setSelectedId(detail.selectedItems[0]?.id ?? null);
        }}
        empty={emptyState}
        ariaLabels={{
          selectionGroupLabel: "Registered domain selection",
          itemSelectionLabel: (_data, item) => `Select ${item.domain_name}`,
          tableLabel: "Registered domains",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              domainsQuery.data ? `(${allDomains.length})` : undefined
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={!selectedDomain || patchMutation.isPending}
                  onClick={() => {
                    if (selectedDomain) {
                      patchMutation.mutate({
                        id: selectedDomain.id,
                        payload: { auto_renew: !selectedDomain.auto_renew },
                      });
                    }
                  }}
                >
                  Toggle auto-renew
                </Button>
                <Button
                  disabled={!selectedDomain || patchMutation.isPending}
                  onClick={() => {
                    if (selectedDomain) {
                      patchMutation.mutate({
                        id: selectedDomain.id,
                        payload: {
                          transfer_lock: !selectedDomain.transfer_lock,
                        },
                      });
                    }
                  }}
                >
                  Toggle transfer lock
                </Button>
                <Button variant="primary" onClick={openRegisterModal}>
                  Register domain
                </Button>
              </SpaceBetween>
            }
          >
            Registered domains
          </Header>
        }
        filter={
          <SpaceBetween size="s">
            {domainsQuery.isError && allDomains.length > 0 && (
              <Alert
                type="error"
                action={
                  <Button onClick={() => void domainsQuery.refetch()}>
                    Retry
                  </Button>
                }
              >
                {domainsQuery.error instanceof ApiError
                  ? domainsQuery.error.message
                  : "Unable to refresh registered domains."}
              </Alert>
            )}
            <TextFilter
              ref={filterRef}
              {...filterProps}
              filteringAriaLabel="Filter registered domains"
              filteringPlaceholder="Find registered domains" // UNVERIFIED-UI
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
              paginationLabel: "Registered domains pagination",
              pageLabel: (pageNumber) => `Page ${pageNumber}`,
            }}
          />
        }
      />

      <Modal
        visible={registerModalOpen}
        onDismiss={() => {
          if (!registerMutation.isPending) {
            setRegisterModalOpen(false);
          }
        }}
        header="Register domain" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setRegisterModalOpen(false)}
                disabled={registerMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleRegisterSubmit}
                loading={registerMutation.isPending}
              >
                Register domain
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {submitError && (
            <Alert type="error" header="Unable to register domain">
              {submitError}
            </Alert>
          )}

          <FormField
            label="Domain name"
            description="Enter the domain name to register (for example, example.com)."
            errorText={domainNameError}
          >
            <Input
              value={domainName}
              onChange={({ detail }) => {
                setDomainName(detail.value);
                setDomainNameError(undefined);
              }}
              placeholder="example.com"
              disabled={registerMutation.isPending}
            />
          </FormField>

          <FormField
            label="Auto-renew"
            description="Automatically renew this domain before it expires."
          >
            <Toggle
              checked={autoRenew}
              onChange={({ detail }) => setAutoRenew(detail.checked)}
              disabled={registerMutation.isPending}
            >
              {autoRenew ? "Enabled" : "Disabled"}
            </Toggle>
          </FormField>

          <FormField
            label="Transfer lock"
            description="Prevent unauthorized domain transfers to another registrar."
          >
            <Toggle
              checked={transferLock}
              onChange={({ detail }) => setTransferLock(detail.checked)}
              disabled={registerMutation.isPending}
            >
              {transferLock ? "Enabled" : "Disabled"}
            </Toggle>
          </FormField>
        </SpaceBetween>
      </Modal>
    </>
  );
}
