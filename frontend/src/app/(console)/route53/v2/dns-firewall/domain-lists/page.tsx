"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCollection } from "@cloudscape-design/collection-hooks";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import { ApiError } from "@/lib/api";
import {
  createFirewallDomainList,
  deleteFirewallDomainList,
  listFirewallDomainLists,
  updateFirewallDomainList,
  type FirewallDomainListOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";

function formatUtcTimestamp(iso: string): string {
  if (!iso) {
    return "-";
  }
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return iso;
  }
  return new Date(parsed)
    .toISOString()
    .replace("T", " ")
    .replace(/\.\d{3}Z$/, " UTC");
}

function parseDomainLines(raw: string): { domains: string[]; error?: string } {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const line of lines) {
    if (/\s/.test(line)) {
      return {
        domains: [],
        error: `Domain entry "${line}" cannot contain spaces.`,
      };
    }
    const key = line.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(line);
    }
  }
  return { domains: deduped };
}

function formatSampleDomains(domains: string[]): string {
  if (domains.length === 0) {
    return "-";
  }
  const sample = domains.slice(0, 3).join(", ");
  return domains.length > 3
    ? `${sample} (+${domains.length - 3} more)`
    : sample;
}

interface ManagedDomainRow {
  domain: string;
}

const MANAGED_DOMAIN_COLUMNS: TableProps.ColumnDefinition<ManagedDomainRow>[] =
  [
    {
      id: "domain",
      header: "Domain",
      cell: (item) => item.domain,
      isRowHeader: true,
    },
  ];

export default function DnsFirewallDomainListsPage() {
  const queryClient = useQueryClient();
  const filterRef = useRef<TextFilterProps.Ref>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  // Add domain list modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDomainsText, setNewDomainsText] = useState("");
  const [newNameError, setNewNameError] = useState<string | undefined>();
  const [newDomainsError, setNewDomainsError] = useState<string | undefined>();
  const [addSubmitError, setAddSubmitError] = useState<string | undefined>();

  // View / Edit domains modal state
  const [inspectingList, setInspectingList] =
    useState<FirewallDomainListOut | null>(null);
  const [editDomainsText, setEditDomainsText] = useState("");
  const [editDomainsError, setEditDomainsError] = useState<string | undefined>();
  const [editSubmitError, setEditSubmitError] = useState<string | undefined>();

  // Delete modal state
  const [deletingList, setDeletingList] =
    useState<FirewallDomainListOut | null>(null);

  const domainListsQuery = useQuery({
    queryKey: ["dns-firewall", "domain-lists"],
    queryFn: listFirewallDomainLists,
  });

  const domainLists = useMemo(
    () => domainListsQuery.data ?? [],
    [domainListsQuery.data],
  );

  const selectedList = useMemo(
    () => domainLists.find((item) => item.id === selectedId) ?? null,
    [domainLists, selectedId],
  );

  const openAddModal = useCallback(() => {
    setNewName("");
    setNewDomainsText("");
    setNewNameError(undefined);
    setNewDomainsError(undefined);
    setAddSubmitError(undefined);
    setAddOpen(true);
  }, []);

  const openInspectModal = useCallback((list: FirewallDomainListOut) => {
    setInspectingList(list);
    setEditDomainsText(list.domains.join("\n"));
    setEditDomainsError(undefined);
    setEditSubmitError(undefined);
  }, []);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: openAddModal,
  });

  const createMutation = useMutation({
    mutationFn: createFirewallDomainList,
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: ["dns-firewall", "domain-lists"],
      });
      setSelectedId(created.id);
      setAddOpen(false);
      addFlash({
        type: "success",
        content: `Successfully created domain list ${created.name}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to create domain list.";
      setAddSubmitError(message);
      addFlash({
        type: "error",
        header: "Failed to create domain list", // UNVERIFIED-UI
        content: message,
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, domains }: { id: string; domains: string[] }) =>
      updateFirewallDomainList(id, { domains }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: ["dns-firewall", "domain-lists"],
      });
      setInspectingList(null);
      addFlash({
        type: "success",
        content: `Successfully updated domains in ${updated.name}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to update domain list.";
      setEditSubmitError(message);
      addFlash({
        type: "error",
        header: "Failed to update domain list", // UNVERIFIED-UI
        content: message,
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFirewallDomainList(id),
    onSuccess: () => {
      const deletedName = deletingList?.name ?? "";
      const deletedId = deletingList?.id;
      void queryClient.invalidateQueries({
        queryKey: ["dns-firewall", "domain-lists"],
      });
      if (deletedId && selectedId === deletedId) {
        setSelectedId(null);
      }
      setDeletingList(null);
      addFlash({
        type: "success",
        content: `Successfully deleted domain list ${deletedName}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to delete domain list.";
      setDeletingList(null);
      addFlash({
        type: "error",
        header: "Failed to delete domain list", // UNVERIFIED-UI
        content: message,
      });
    },
  });

  const {
    items,
    filteredItemsCount,
    collectionProps,
    filterProps,
    paginationProps,
    actions,
  } = useCollection(domainLists, {
    filtering: {
      filteringFunction: (item, filteringText) => {
        const needle = filteringText.trim().toLowerCase();
        if (!needle) {
          return true;
        }
        return (
          item.name.toLowerCase().includes(needle) ||
          item.id.toLowerCase().includes(needle) ||
          item.domains.some((d) => d.toLowerCase().includes(needle))
        );
      },
    },
    pagination: { pageSize: 20 },
    sorting: {
      defaultState: {
        sortingColumn: { sortingField: "name" },
        isDescending: false,
      },
    },
  });

  const columnDefinitions = useMemo<
    TableProps.ColumnDefinition<FirewallDomainListOut>[]
  >(
    () => [
      {
        id: "name",
        header: "Name",
        sortingField: "name",
        isRowHeader: true,
        cell: (item) => (
          <Button
            variant="inline-link"
            onClick={() => openInspectModal(item)}
          >
            {item.name}
          </Button>
        ),
      },
      {
        id: "id",
        header: "ID",
        sortingField: "id",
        cell: (item) => item.id,
      },
      {
        id: "managed",
        header: "Type", // UNVERIFIED-UI
        sortingComparator: (a, b) =>
          Number(b.is_managed) - Number(a.is_managed),
        cell: (item) =>
          item.is_managed ? (
            <StatusIndicator type="info">AWS managed</StatusIndicator>
          ) : (
            <StatusIndicator type="success">Custom</StatusIndicator>
          ),
      },
      {
        id: "domain_count",
        header: "Domain count", // UNVERIFIED-UI
        sortingComparator: (a, b) => a.domains.length - b.domains.length,
        cell: (item) => item.domains.length,
      },
      {
        id: "sample_domains",
        header: "Sample domains", // UNVERIFIED-UI
        cell: (item) => formatSampleDomains(item.domains),
      },
      {
        id: "created_at",
        header: "Created", // UNVERIFIED-UI
        sortingField: "created_at",
        cell: (item) => formatUtcTimestamp(item.created_at),
      },
    ],
    [openInspectModal],
  );

  const handleCreateSubmit = () => {
    const trimmedName = newName.trim();
    let hasError = false;

    if (!trimmedName) {
      setNewNameError("Domain list name is required.");
      hasError = true;
    } else if (trimmedName.length > 128) {
      setNewNameError("Domain list name must be 128 characters or fewer.");
      hasError = true;
    } else {
      setNewNameError(undefined);
    }

    const parsed = parseDomainLines(newDomainsText);
    if (parsed.error) {
      setNewDomainsError(parsed.error);
      hasError = true;
    } else {
      setNewDomainsError(undefined);
    }

    if (hasError) {
      return;
    }

    setAddSubmitError(undefined);
    createMutation.mutate({
      name: trimmedName,
      domains: parsed.domains,
    });
  };

  const handleEditSave = () => {
    if (!inspectingList || inspectingList.is_managed) {
      return;
    }
    const parsed = parseDomainLines(editDomainsText);
    if (parsed.error) {
      setEditDomainsError(parsed.error);
      return;
    }
    setEditDomainsError(undefined);
    setEditSubmitError(undefined);
    updateMutation.mutate({
      id: inspectingList.id,
      domains: parsed.domains,
    });
  };

  const emptyState = useMemo(() => {
    if (domainListsQuery.isError) {
      const errorMessage =
        domainListsQuery.error instanceof ApiError
          ? domainListsQuery.error.message
          : "Unable to load DNS Firewall domain lists.";
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading domain lists"
            action={
              <Button onClick={() => void domainListsQuery.refetch()}>
                Retry
              </Button>
            }
          >
            {errorMessage}
          </Alert>
        </Box>
      );
    }

    if (filterProps.filteringText.trim().length > 0) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching domain lists</Box>
            <Box variant="p" color="text-body-secondary">
              No domain lists match the current filter criteria.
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
          <Box variant="strong">No domain lists</Box>
          <Box variant="p" color="text-body-secondary">
            Add a custom domain list to use in DNS Firewall rule groups.
          </Box>
          <Button variant="primary" onClick={openAddModal}>
            Add domain list
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [
    actions,
    domainListsQuery,
    filterProps.filteringText,
    openAddModal,
  ]);

  const managedRows = useMemo<ManagedDomainRow[]>(
    () =>
      inspectingList
        ? inspectingList.domains.map((domain) => ({ domain }))
        : [],
    [inspectingList],
  );

  return (
    <>
      <Table
        variant="full-page"
        stickyHeader
        selectionType="single"
        trackBy="id"
        items={items}
        columnDefinitions={columnDefinitions}
        loading={domainListsQuery.isLoading}
        loadingText="Loading domain lists"
        selectedItems={selectedList ? [selectedList] : []}
        onSelectionChange={({ detail }) => {
          setSelectedId(detail.selectedItems[0]?.id ?? null);
        }}
        sortingColumn={collectionProps.sortingColumn}
        sortingDescending={collectionProps.sortingDescending}
        onSortingChange={collectionProps.onSortingChange}
        empty={emptyState}
        ariaLabels={{
          selectionGroupLabel: "Domain list selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "DNS Firewall domain lists",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              domainListsQuery.data ? `(${domainLists.length})` : undefined
            }
            description="Manage AWS-managed and custom domain lists for Route 53 Resolver DNS Firewall." // UNVERIFIED-UI
            info={
              <Link variant="info" onFollow={() => setInfoOpen(true)}>
                Info
              </Link>
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={!selectedList}
                  onClick={() => {
                    if (selectedList) {
                      openInspectModal(selectedList);
                    }
                  }}
                >
                  View / Edit domains
                </Button>
                <Button
                  disabled={!selectedList || selectedList.is_managed}
                  onClick={() => {
                    if (selectedList && !selectedList.is_managed) {
                      setDeletingList(selectedList);
                    }
                  }}
                >
                  Delete
                </Button>
                <Button variant="primary" onClick={openAddModal}>
                  Add domain list
                </Button>
              </SpaceBetween>
            }
          >
            Domain lists
          </Header>
        }
        filter={
          <SpaceBetween size="s">
            {domainListsQuery.isError && domainLists.length > 0 && (
              <Alert
                type="error"
                action={
                  <Button onClick={() => void domainListsQuery.refetch()}>
                    Retry
                  </Button>
                }
              >
                {domainListsQuery.error instanceof ApiError
                  ? domainListsQuery.error.message
                  : "Unable to refresh domain lists."}
              </Alert>
            )}
            <TextFilter
              ref={filterRef}
              filteringText={filterProps.filteringText}
              onChange={filterProps.onChange}
              filteringPlaceholder="Find domain lists by name, ID, or domain" // UNVERIFIED-UI
              filteringAriaLabel="Filter domain lists"
              filteringClearAriaLabel="Clear filter"
              countText={
                filteredItemsCount !== undefined
                  ? `${filteredItemsCount} ${filteredItemsCount === 1 ? "match" : "matches"}`
                  : undefined
              }
            />
          </SpaceBetween>
        }
        pagination={
          <Pagination
            currentPageIndex={paginationProps.currentPageIndex}
            pagesCount={Math.max(1, paginationProps.pagesCount)}
            onChange={paginationProps.onChange}
            ariaLabels={{
              nextPageLabel: "Next page",
              previousPageLabel: "Previous page",
              pageLabel: (pageNumber) => `Page ${pageNumber}`,
            }}
          />
        }
      />

      {/* Add domain list modal */}
      <Modal
        visible={addOpen}
        onDismiss={() => setAddOpen(false)}
        size="medium"
        header="Add domain list" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setAddOpen(false)}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateSubmit}
                loading={createMutation.isPending}
              >
                Add domain list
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
          <Form errorText={addSubmitError}>
            <SpaceBetween size="m">
              <FormField
                label="Domain list name" // UNVERIFIED-UI
                description="Enter a unique name between 1 and 128 characters."
                errorText={newNameError}
              >
                <Input
                  value={newName}
                  onChange={({ detail }) => {
                    setNewName(detail.value);
                    setNewNameError(undefined);
                  }}
                  placeholder="blocked-ads-domains"
                  disabled={createMutation.isPending}
                />
              </FormField>

              <FormField
                label="Domains" // UNVERIFIED-UI
                description="Enter one domain or wildcard pattern per line (for example, *.ads.example.net)."
                errorText={newDomainsError}
              >
                <Textarea
                  value={newDomainsText}
                  onChange={({ detail }) => {
                    setNewDomainsText(detail.value);
                    setNewDomainsError(undefined);
                  }}
                  rows={8}
                  placeholder={"*.ads.example.net\ntracker.example.com"}
                  disabled={createMutation.isPending}
                />
              </FormField>
            </SpaceBetween>
          </Form>
        </form>
      </Modal>

      {/* View / Edit domains modal */}
      <Modal
        visible={inspectingList !== null}
        onDismiss={() => setInspectingList(null)}
        size="large"
        header={
          inspectingList
            ? inspectingList.is_managed
              ? `View domains: ${inspectingList.name}`
              : `View / Edit domains: ${inspectingList.name}`
            : "Domain list"
        }
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant={inspectingList?.is_managed ? "primary" : "link"}
                onClick={() => setInspectingList(null)}
                disabled={updateMutation.isPending}
              >
                {inspectingList?.is_managed ? "Close" : "Cancel"}
              </Button>
              {inspectingList && !inspectingList.is_managed && (
                <Button
                  variant="primary"
                  onClick={handleEditSave}
                  loading={updateMutation.isPending}
                >
                  Save changes
                </Button>
              )}
            </SpaceBetween>
          </Box>
        }
      >
        {inspectingList && (
          <SpaceBetween size="m">
            <KeyValuePairs
              columns={3}
              ariaLabel="Domain list details"
              items={[
                {
                  label: "Domain list ID",
                  value: (
                    <CopyToClipboard
                      variant="inline"
                      textToCopy={inspectingList.id}
                      copyButtonAriaLabel="Copy domain list ID"
                      copySuccessText="Copied"
                      copyErrorText="Failed to copy"
                    />
                  ),
                },
                {
                  label: "Type",
                  value: inspectingList.is_managed ? (
                    <StatusIndicator type="info">AWS managed</StatusIndicator>
                  ) : (
                    <StatusIndicator type="success">Custom</StatusIndicator>
                  ),
                },
                {
                  label: "Domain count",
                  value: String(inspectingList.domains.length),
                },
              ]}
            />

            {inspectingList.is_managed ? (
              <SpaceBetween size="s">
                <Alert type="info">
                  AWS-managed domain lists are maintained by AWS and cannot be
                  edited or deleted.
                </Alert>
                <Table
                  variant="embedded"
                  trackBy="domain"
                  items={managedRows}
                  columnDefinitions={MANAGED_DOMAIN_COLUMNS}
                  ariaLabels={{
                    tableLabel: "Managed domains",
                  }}
                  empty={
                    <Box textAlign="center" color="text-body-secondary">
                      No domains in this list.
                    </Box>
                  }
                />
              </SpaceBetween>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handleEditSave();
                }}
              >
                <Form errorText={editSubmitError}>
                  <FormField
                    label="Domains" // UNVERIFIED-UI
                    description="Enter one domain or wildcard pattern per line. Saving replaces the domains in this list."
                    errorText={editDomainsError}
                  >
                    <Textarea
                      value={editDomainsText}
                      onChange={({ detail }) => {
                        setEditDomainsText(detail.value);
                        setEditDomainsError(undefined);
                      }}
                      rows={10}
                      placeholder={"*.ads.example.net\ntracker.example.com"}
                      disabled={updateMutation.isPending}
                    />
                  </FormField>
                </Form>
              </form>
            )}
          </SpaceBetween>
        )}
      </Modal>

      {/* Delete confirmation modal */}
      <Modal
        visible={deletingList !== null}
        onDismiss={() => setDeletingList(null)}
        header="Delete domain list" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setDeletingList(null)}
                disabled={deleteMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={deleteMutation.isPending}
                onClick={() => {
                  if (deletingList) {
                    deleteMutation.mutate(deletingList.id);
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
            Deleting a domain list is irreversible. Any DNS Firewall rules
            referencing this list will no longer match its domains.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete domain list{" "}
            <strong>{deletingList?.name}</strong> ({deletingList?.id})?
          </Box>
        </SpaceBetween>
      </Modal>

      {/* Info modal */}
      <Modal
        visible={infoOpen}
        onDismiss={() => setInfoOpen(false)}
        header="DNS Firewall domain lists"
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setInfoOpen(false)}>
              Close
            </Button>
          </Box>
        }
      >
        <Box variant="p">
          DNS Firewall domain lists contain domain names or wildcard domain
          patterns that you reference in firewall rule groups to allow, block,
          or alert on outbound DNS queries from your VPCs.
        </Box>
      </Modal>
    </>
  );
}
