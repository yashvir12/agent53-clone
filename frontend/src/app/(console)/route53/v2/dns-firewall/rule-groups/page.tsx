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
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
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
  createFirewallRuleGroup,
  deleteFirewallRuleGroup,
  listFirewallDomainLists,
  listFirewallRuleGroups,
  type FirewallRuleGroupOut,
  type FirewallRuleItem,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";

type FirewallAction = FirewallRuleItem["action"];

const ACTION_OPTIONS: SelectProps.Option[] = [
  { value: "ALLOW", label: "ALLOW" },
  { value: "BLOCK", label: "BLOCK" },
  { value: "ALERT", label: "ALERT" },
];

interface EditableRuleRow {
  rowId: string;
  name: string;
  priority: string;
  action: FirewallAction;
  domainListId: string;
  nameError?: string;
  priorityError?: string;
  domainListError?: string;
}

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

function renderActionIndicator(action: FirewallAction) {
  if (action === "ALLOW") {
    return <StatusIndicator type="success">ALLOW</StatusIndicator>;
  }
  if (action === "BLOCK") {
    return <StatusIndicator type="error">BLOCK</StatusIndicator>;
  }
  return <StatusIndicator type="warning">ALERT</StatusIndicator>;
}

function formatShareStatus(shareStatus: string): string {
  if (shareStatus === "NOT_SHARED") {
    return "Not shared";
  }
  if (shareStatus === "SHARED_WITH_ME") {
    return "Shared with me";
  }
  if (shareStatus === "SHARED_BY_ME") {
    return "Shared by me";
  }
  return shareStatus;
}

export default function DnsFirewallRuleGroupsPage() {
  const queryClient = useQueryClient();
  const filterRef = useRef<TextFilterProps.Ref>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  // View rules modal state
  const [viewingGroup, setViewingGroup] =
    useState<FirewallRuleGroupOut | null>(null);

  // Create rule group modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupNameError, setGroupNameError] = useState<string | undefined>();
  const [ruleRows, setRuleRows] = useState<EditableRuleRow[]>([]);
  const [nextRowSeq, setNextRowSeq] = useState(2);
  const [createSubmitError, setCreateSubmitError] = useState<
    string | undefined
  >();

  // Delete modal state
  const [deletingGroup, setDeletingGroup] =
    useState<FirewallRuleGroupOut | null>(null);

  const ruleGroupsQuery = useQuery({
    queryKey: ["dns-firewall", "rule-groups"],
    queryFn: listFirewallRuleGroups,
  });

  const domainListsQuery = useQuery({
    queryKey: ["dns-firewall", "domain-lists"],
    queryFn: listFirewallDomainLists,
  });

  const ruleGroups = useMemo(
    () => ruleGroupsQuery.data ?? [],
    [ruleGroupsQuery.data],
  );

  const domainLists = useMemo(
    () => domainListsQuery.data ?? [],
    [domainListsQuery.data],
  );

  const domainListById = useMemo(() => {
    const map = new Map<string, string>();
    for (const dl of domainLists) {
      map.set(dl.id, dl.name);
    }
    return map;
  }, [domainLists]);

  const domainListOptions = useMemo<SelectProps.Option[]>(
    () =>
      domainLists.map((dl) => ({
        value: dl.id,
        label: dl.name,
        description: `${dl.is_managed ? "AWS managed" : "Custom"} · ${dl.domains.length} ${dl.domains.length === 1 ? "domain" : "domains"}`,
      })),
    [domainLists],
  );

  const selectedGroup = useMemo(
    () => ruleGroups.find((item) => item.id === selectedId) ?? null,
    [ruleGroups, selectedId],
  );

  const resolveDomainListName = useCallback(
    (rule: FirewallRuleItem): string =>
      rule.domain_list_name ||
      domainListById.get(rule.domain_list_id) ||
      rule.domain_list_id,
    [domainListById],
  );

  const openCreateModal = useCallback(() => {
    setGroupName("");
    setGroupNameError(undefined);
    setCreateSubmitError(undefined);
    const defaultDomainListId = domainLists[0]?.id ?? "";
    setRuleRows([
      {
        rowId: "rule-row-1",
        name: "",
        priority: "100",
        action: "BLOCK",
        domainListId: defaultDomainListId,
      },
    ]);
    setNextRowSeq(2);
    setCreateOpen(true);
  }, [domainLists]);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: openCreateModal,
  });

  const createMutation = useMutation({
    mutationFn: createFirewallRuleGroup,
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: ["dns-firewall", "rule-groups"],
      });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSelectedId(created.id);
      setCreateOpen(false);
      addFlash({
        type: "success",
        content: `Successfully created rule group ${created.name}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to create rule group.";
      setCreateSubmitError(message);
      addFlash({
        type: "error",
        header: "Failed to create rule group", // UNVERIFIED-UI
        content: message,
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFirewallRuleGroup(id),
    onSuccess: () => {
      const deletedName = deletingGroup?.name ?? "";
      const deletedId = deletingGroup?.id;
      void queryClient.invalidateQueries({
        queryKey: ["dns-firewall", "rule-groups"],
      });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      if (deletedId && selectedId === deletedId) {
        setSelectedId(null);
      }
      setDeletingGroup(null);
      addFlash({
        type: "success",
        content: `Successfully deleted rule group ${deletedName}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to delete rule group.";
      setDeletingGroup(null);
      addFlash({
        type: "error",
        header: "Failed to delete rule group", // UNVERIFIED-UI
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
  } = useCollection(ruleGroups, {
    filtering: {
      filteringFunction: (item, filteringText) => {
        const needle = filteringText.trim().toLowerCase();
        if (!needle) {
          return true;
        }
        return (
          item.name.toLowerCase().includes(needle) ||
          item.id.toLowerCase().includes(needle) ||
          item.owner_account.toLowerCase().includes(needle) ||
          item.share_status.toLowerCase().includes(needle) ||
          item.rules.some(
            (r) =>
              r.name.toLowerCase().includes(needle) ||
              r.action.toLowerCase().includes(needle) ||
              resolveDomainListName(r).toLowerCase().includes(needle),
          )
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
    TableProps.ColumnDefinition<FirewallRuleGroupOut>[]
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
            onClick={() => setViewingGroup(item)}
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
        id: "rule_count",
        header: "Rule count", // UNVERIFIED-UI
        sortingComparator: (a, b) => a.rules.length - b.rules.length,
        cell: (item) => item.rules.length,
      },
      {
        id: "rules_summary",
        header: "Rules summary", // UNVERIFIED-UI
        cell: (item) => {
          if (item.rules.length === 0) {
            return "-";
          }
          const sortedRules = [...item.rules].sort(
            (a, b) => a.priority - b.priority,
          );
          const visible = sortedRules.slice(0, 3);
          return (
            <SpaceBetween size="xxxs">
              {visible.map((rule) => (
                <div key={`${rule.priority}-${rule.name}`}>
                  {rule.priority}: {rule.action} ({resolveDomainListName(rule)})
                </div>
              ))}
              {sortedRules.length > 3 && (
                <Box variant="small" color="text-body-secondary">
                  +{sortedRules.length - 3} more
                </Box>
              )}
            </SpaceBetween>
          );
        },
      },
      {
        id: "owner_account",
        header: "Owner account", // UNVERIFIED-UI
        sortingField: "owner_account",
        cell: (item) => item.owner_account,
      },
      {
        id: "share_status",
        header: "Share status", // UNVERIFIED-UI
        sortingField: "share_status",
        cell: (item) => formatShareStatus(item.share_status),
      },
      {
        id: "created_at",
        header: "Created", // UNVERIFIED-UI
        sortingField: "created_at",
        cell: (item) => formatUtcTimestamp(item.created_at),
      },
    ],
    [resolveDomainListName],
  );

  const viewRuleColumns = useMemo<
    TableProps.ColumnDefinition<FirewallRuleItem>[]
  >(
    () => [
      {
        id: "priority",
        header: "Priority",
        cell: (rule) => rule.priority,
      },
      {
        id: "name",
        header: "Rule name",
        isRowHeader: true,
        cell: (rule) => rule.name,
      },
      {
        id: "action",
        header: "Action",
        cell: (rule) => renderActionIndicator(rule.action),
      },
      {
        id: "domain_list",
        header: "Domain list",
        cell: (rule) => (
          <SpaceBetween size="xxxs">
            <span>{resolveDomainListName(rule)}</span>
            <Box variant="small" color="text-body-secondary">
              {rule.domain_list_id}
            </Box>
          </SpaceBetween>
        ),
      },
    ],
    [resolveDomainListName],
  );

  const sortedViewingRules = useMemo(
    () =>
      viewingGroup
        ? [...viewingGroup.rules].sort((a, b) => a.priority - b.priority)
        : [],
    [viewingGroup],
  );

  const handleAddRuleRow = () => {
    const maxPriority = ruleRows.reduce((max, row) => {
      const parsed = Number.parseInt(row.priority, 10);
      return Number.isFinite(parsed) && parsed > max ? parsed : max;
    }, 0);
    const nextPriority = Math.min(65535, Math.max(100, maxPriority + 100));
    const seq = nextRowSeq;
    setNextRowSeq(seq + 1);
    setRuleRows((prev) => [
      ...prev,
      {
        rowId: `rule-row-${seq}`,
        name: "",
        priority: String(nextPriority),
        action: "BLOCK",
        domainListId: domainLists[0]?.id ?? "",
      },
    ]);
    setCreateSubmitError(undefined);
  };

  const handleRemoveRuleRow = (rowId: string) => {
    if (ruleRows.length <= 1) {
      return;
    }
    setRuleRows((prev) => prev.filter((row) => row.rowId !== rowId));
    setCreateSubmitError(undefined);
  };

  const updateRuleRow = (
    rowId: string,
    patch: Partial<Omit<EditableRuleRow, "rowId">>,
  ) => {
    setCreateSubmitError(undefined);
    setRuleRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    );
  };

  const handleCreateSubmit = () => {
    let hasError = false;
    const trimmedGroupName = groupName.trim();
    if (!trimmedGroupName) {
      setGroupNameError("Rule group name is required.");
      hasError = true;
    } else if (trimmedGroupName.length > 128) {
      setGroupNameError("Rule group name must be 128 characters or fewer.");
      hasError = true;
    } else {
      setGroupNameError(undefined);
    }

    if (ruleRows.length === 0) {
      setCreateSubmitError("Add at least one rule to the rule group.");
      return;
    }

    const seenRuleNames = new Set<string>();
    const seenPriorities = new Set<number>();

    const validatedRows = ruleRows.map((row) => {
      const trimmedName = row.name.trim();
      let nameError: string | undefined;
      let priorityError: string | undefined;
      let domainListError: string | undefined;

      if (!trimmedName) {
        nameError = "Rule name is required.";
        hasError = true;
      } else if (trimmedName.length > 128) {
        nameError = "Rule name must be 128 characters or fewer.";
        hasError = true;
      } else if (seenRuleNames.has(trimmedName.toLowerCase())) {
        nameError = "Rule names must be unique within a rule group.";
        hasError = true;
      } else {
        seenRuleNames.add(trimmedName.toLowerCase());
      }

      const priorityNum = Number.parseInt(row.priority.trim(), 10);
      if (
        !/^\d+$/.test(row.priority.trim()) ||
        !Number.isInteger(priorityNum) ||
        priorityNum < 1 ||
        priorityNum > 65535
      ) {
        priorityError = "Priority must be a whole number from 1 to 65535.";
        hasError = true;
      } else if (seenPriorities.has(priorityNum)) {
        priorityError = "Priorities must be unique within a rule group.";
        hasError = true;
      } else {
        seenPriorities.add(priorityNum);
      }

      if (!row.domainListId) {
        domainListError = "Select a domain list.";
        hasError = true;
      }

      return { ...row, nameError, priorityError, domainListError };
    });

    if (hasError) {
      setRuleRows(validatedRows);
      return;
    }

    const rules: FirewallRuleItem[] = validatedRows.map((row) => ({
      name: row.name.trim(),
      priority: Number.parseInt(row.priority.trim(), 10),
      action: row.action,
      domain_list_id: row.domainListId,
      domain_list_name: domainListById.get(row.domainListId) ?? "",
    }));

    setCreateSubmitError(undefined);
    createMutation.mutate({
      name: trimmedGroupName,
      rules,
    });
  };

  const emptyState = useMemo(() => {
    if (ruleGroupsQuery.isError) {
      const errorMessage =
        ruleGroupsQuery.error instanceof ApiError
          ? ruleGroupsQuery.error.message
          : "Unable to load DNS Firewall rule groups.";
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading rule groups"
            action={
              <Button onClick={() => void ruleGroupsQuery.refetch()}>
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
            <Box variant="strong">No matching rule groups</Box>
            <Box variant="p" color="text-body-secondary">
              No rule groups match the current filter criteria.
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
          <Box variant="strong">No rule groups</Box>
          <Box variant="p" color="text-body-secondary">
            Create a DNS Firewall rule group to filter outbound DNS queries from
            your VPCs.
          </Box>
          <Button variant="primary" onClick={openCreateModal}>
            Create rule group
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [
    actions,
    filterProps.filteringText,
    openCreateModal,
    ruleGroupsQuery,
  ]);

  return (
    <>
      <Table
        variant="full-page"
        stickyHeader
        selectionType="single"
        trackBy="id"
        items={items}
        columnDefinitions={columnDefinitions}
        loading={ruleGroupsQuery.isLoading}
        loadingText="Loading rule groups"
        selectedItems={selectedGroup ? [selectedGroup] : []}
        onSelectionChange={({ detail }) => {
          setSelectedId(detail.selectedItems[0]?.id ?? null);
        }}
        sortingColumn={collectionProps.sortingColumn}
        sortingDescending={collectionProps.sortingDescending}
        onSortingChange={collectionProps.onSortingChange}
        empty={emptyState}
        ariaLabels={{
          selectionGroupLabel: "Rule group selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "DNS Firewall rule groups",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              ruleGroupsQuery.data ? `(${ruleGroups.length})` : undefined
            }
            description="Create and manage Route 53 Resolver DNS Firewall rule groups to filter outbound DNS traffic." // UNVERIFIED-UI
            info={
              <Link variant="info" onFollow={() => setInfoOpen(true)}>
                Info
              </Link>
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={!selectedGroup}
                  onClick={() => {
                    if (selectedGroup) {
                      setViewingGroup(selectedGroup);
                    }
                  }}
                >
                  View rules
                </Button>
                <Button
                  disabled={!selectedGroup}
                  onClick={() => {
                    if (selectedGroup) {
                      setDeletingGroup(selectedGroup);
                    }
                  }}
                >
                  Delete
                </Button>
                <Button variant="primary" onClick={openCreateModal}>
                  Create rule group
                </Button>
              </SpaceBetween>
            }
          >
            Rule groups
          </Header>
        }
        filter={
          <SpaceBetween size="s">
            {ruleGroupsQuery.isError && ruleGroups.length > 0 && (
              <Alert
                type="error"
                action={
                  <Button onClick={() => void ruleGroupsQuery.refetch()}>
                    Retry
                  </Button>
                }
              >
                {ruleGroupsQuery.error instanceof ApiError
                  ? ruleGroupsQuery.error.message
                  : "Unable to refresh rule groups."}
              </Alert>
            )}
            <TextFilter
              ref={filterRef}
              filteringText={filterProps.filteringText}
              onChange={filterProps.onChange}
              filteringPlaceholder="Find rule groups by name, ID, or rule" // UNVERIFIED-UI
              filteringAriaLabel="Filter rule groups"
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

      {/* View rules modal */}
      <Modal
        visible={viewingGroup !== null}
        onDismiss={() => setViewingGroup(null)}
        size="large"
        header={
          viewingGroup
            ? `Rules for ${viewingGroup.name}`
            : "Rule group rules"
        }
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setViewingGroup(null)}>
              Close
            </Button>
          </Box>
        }
      >
        {viewingGroup && (
          <SpaceBetween size="m">
            <KeyValuePairs
              columns={3}
              ariaLabel="Rule group details"
              items={[
                {
                  label: "Rule group ID",
                  value: (
                    <CopyToClipboard
                      variant="inline"
                      textToCopy={viewingGroup.id}
                      copyButtonAriaLabel="Copy rule group ID"
                      copySuccessText="Copied"
                      copyErrorText="Failed to copy"
                    />
                  ),
                },
                {
                  label: "Owner account",
                  value: viewingGroup.owner_account,
                },
                {
                  label: "Share status",
                  value: formatShareStatus(viewingGroup.share_status),
                },
                {
                  label: "Created",
                  value: formatUtcTimestamp(viewingGroup.created_at),
                },
              ]}
            />

            <Table
              variant="embedded"
              trackBy={(item) =>
                `${item.priority}-${item.name}-${item.domain_list_id}`
              }
              items={sortedViewingRules}
              columnDefinitions={viewRuleColumns}
              ariaLabels={{
                tableLabel: "Firewall rule group rules",
              }}
              empty={
                <Box textAlign="center" color="text-body-secondary">
                  This rule group has no rules.
                </Box>
              }
            />
          </SpaceBetween>
        )}
      </Modal>

      {/* Create rule group modal */}
      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        size="large"
        header="Create rule group" // UNVERIFIED-UI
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
                Create rule group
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
          <Form errorText={createSubmitError}>
            <SpaceBetween size="l">
              <FormField
                label="Rule group name" // UNVERIFIED-UI
                description="Enter a unique name between 1 and 128 characters."
                errorText={groupNameError}
              >
                <Input
                  value={groupName}
                  onChange={({ detail }) => {
                    setGroupName(detail.value);
                    setGroupNameError(undefined);
                  }}
                  placeholder="prod-egress-rules"
                  disabled={createMutation.isPending}
                />
              </FormField>

              <SpaceBetween size="s">
                <Header
                  variant="h3"
                  description="Rules are evaluated in ascending priority order (lowest number first)." // UNVERIFIED-UI
                >
                  Rules
                </Header>

                {domainListsQuery.isError && (
                  <Alert
                    type="error"
                    action={
                      <Button onClick={() => void domainListsQuery.refetch()}>
                        Retry
                      </Button>
                    }
                  >
                    Unable to load domain lists.
                  </Alert>
                )}

                {ruleRows.map((row, idx) => {
                  const selectedAction =
                    ACTION_OPTIONS.find((opt) => opt.value === row.action) ??
                    ACTION_OPTIONS[1];
                  const selectedDomainList =
                    domainListOptions.find(
                      (opt) => opt.value === row.domainListId,
                    ) ?? null;

                  return (
                    <Grid
                      key={row.rowId}
                      gridDefinition={[
                        { colspan: { default: 12, xs: 3 } },
                        { colspan: { default: 12, xs: 2 } },
                        { colspan: { default: 12, xs: 2 } },
                        { colspan: { default: 12, xs: 3 } },
                        { colspan: { default: 12, xs: 2 } },
                      ]}
                    >
                      <FormField
                        label={idx === 0 ? "Rule name" : undefined}
                        errorText={row.nameError}
                      >
                        <Input
                          value={row.name}
                          onChange={({ detail }) =>
                            updateRuleRow(row.rowId, {
                              name: detail.value,
                              nameError: undefined,
                            })
                          }
                          placeholder="block-ads"
                          ariaLabel={`Rule name ${idx + 1}`}
                          disabled={createMutation.isPending}
                        />
                      </FormField>

                      <FormField
                        label={idx === 0 ? "Priority" : undefined}
                        errorText={row.priorityError}
                      >
                        <Input
                          type="number"
                          inputMode="numeric"
                          value={row.priority}
                          onChange={({ detail }) =>
                            updateRuleRow(row.rowId, {
                              priority: detail.value,
                              priorityError: undefined,
                            })
                          }
                          placeholder="100"
                          ariaLabel={`Priority ${idx + 1}`}
                          disabled={createMutation.isPending}
                        />
                      </FormField>

                      <FormField label={idx === 0 ? "Action" : undefined}>
                        <Select
                          selectedOption={selectedAction}
                          options={ACTION_OPTIONS}
                          onChange={({ detail }) => {
                            const nextAction = detail.selectedOption
                              .value as FirewallAction;
                            if (nextAction) {
                              updateRuleRow(row.rowId, { action: nextAction });
                            }
                          }}
                          ariaLabel={`Action ${idx + 1}`}
                          disabled={createMutation.isPending}
                        />
                      </FormField>

                      <FormField
                        label={idx === 0 ? "Domain list" : undefined}
                        errorText={row.domainListError}
                      >
                        <Select
                          selectedOption={selectedDomainList}
                          options={domainListOptions}
                          placeholder="Select domain list"
                          empty="No domain lists available"
                          loadingText="Loading domain lists"
                          statusType={
                            domainListsQuery.isLoading ? "loading" : "finished"
                          }
                          filteringType="auto"
                          onChange={({ detail }) =>
                            updateRuleRow(row.rowId, {
                              domainListId: detail.selectedOption.value ?? "",
                              domainListError: undefined,
                            })
                          }
                          ariaLabel={`Domain list ${idx + 1}`}
                          disabled={createMutation.isPending}
                        />
                      </FormField>

                      <FormField label={idx === 0 ? "Remove" : undefined}>
                        <Button
                          onClick={() => handleRemoveRuleRow(row.rowId)}
                          disabled={
                            ruleRows.length <= 1 || createMutation.isPending
                          }
                          ariaLabel={`Remove rule ${idx + 1}`}
                        >
                          Remove
                        </Button>
                      </FormField>
                    </Grid>
                  );
                })}

                <div>
                  <Button
                    onClick={handleAddRuleRow}
                    disabled={createMutation.isPending}
                  >
                    Add rule
                  </Button>
                </div>
              </SpaceBetween>
            </SpaceBetween>
          </Form>
        </form>
      </Modal>

      {/* Delete rule group modal */}
      <Modal
        visible={deletingGroup !== null}
        onDismiss={() => setDeletingGroup(null)}
        header="Delete rule group" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setDeletingGroup(null)}
                disabled={deleteMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={deleteMutation.isPending}
                onClick={() => {
                  if (deletingGroup) {
                    deleteMutation.mutate(deletingGroup.id);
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
            Deleting a rule group is irreversible and removes all rules inside
            this rule group.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete rule group{" "}
            <strong>{deletingGroup?.name}</strong> ({deletingGroup?.id})?
          </Box>
        </SpaceBetween>
      </Modal>

      {/* Info modal */}
      <Modal
        visible={infoOpen}
        onDismiss={() => setInfoOpen(false)}
        header="DNS Firewall rule groups"
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setInfoOpen(false)}>
              Close
            </Button>
          </Box>
        }
      >
        <Box variant="p">
          A DNS Firewall rule group is a reusable collection of rules that
          inspect outbound DNS queries against domain lists and take an ALLOW,
          BLOCK, or ALERT action based on priority order.
        </Box>
      </Modal>
    </>
  );
}
