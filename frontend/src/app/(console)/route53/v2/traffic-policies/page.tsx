"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import { ApiError } from "@/lib/api";
import {
  createTrafficPolicy,
  deleteTrafficPolicy,
  listTrafficPolicies,
  type TrafficPolicyCreate,
  type TrafficPolicyOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";

type SortField = "name" | "id" | "latest_version" | "created_at";

const PAGE_SIZE = 10;

const DEFAULT_POLICY_DOCUMENT = JSON.stringify(
  {
    AWSPolicyFormatVersion: "2015-10-01",
    RecordType: "A",
    StartRule: "weighted-root",
    Endpoints: {
      primary: { Type: "value", Value: "192.0.2.10" },
      secondary: { Type: "value", Value: "198.51.100.10" },
    },
    Rules: {
      "weighted-root": {
        RuleType: "weighted",
        Items: [
          { Weight: 80, EndpointReference: "primary" },
          { Weight: 20, EndpointReference: "secondary" },
        ],
      },
    },
  },
  null,
  2,
);

function formatUtcTimestamp(iso: string): string {
  if (!iso) return "-";
  return `${iso.slice(0, 19).replace("T", " ")} UTC`;
}

interface PolicyFieldErrors {
  name?: string;
  comment?: string;
  document?: string;
}

export default function TrafficPoliciesPage() {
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
  const [comment, setComment] = useState("");
  const [documentText, setDocumentText] = useState(DEFAULT_POLICY_DOCUMENT);
  const [fieldErrors, setFieldErrors] = useState<PolicyFieldErrors>({});
  const [createError, setCreateError] = useState<string | undefined>();

  // View JSON modal state
  const [viewTarget, setViewTarget] = useState<TrafficPolicyOut | null>(null);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<TrafficPolicyOut | null>(
    null,
  );

  const openCreateModal = useCallback(() => {
    setName("");
    setComment("");
    setDocumentText(DEFAULT_POLICY_DOCUMENT);
    setFieldErrors({});
    setCreateError(undefined);
    setCreateOpen(true);
  }, []);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: openCreateModal,
  });

  const policiesQuery = useQuery({
    queryKey: ["traffic-policies"],
    queryFn: listTrafficPolicies,
  });

  const createMutation = useMutation({
    mutationFn: (payload: TrafficPolicyCreate) => createTrafficPolicy(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["traffic-policies"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Created traffic policy ${created.name}.`, // UNVERIFIED-UI
      });
      setCreateOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const nextErrors: PolicyFieldErrors = {};
        let mapped = false;
        for (const f of err.fields ?? []) {
          if (
            f.field === "name" ||
            f.field === "comment" ||
            f.field === "document"
          ) {
            nextErrors[f.field] = f.message;
            mapped = true;
          }
        }
        setFieldErrors(nextErrors);
        setCreateError(mapped ? undefined : err.message);
      } else {
        setCreateError("Failed to create traffic policy.");
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTrafficPolicy(id),
    onSuccess: () => {
      const deletedName = deleteTarget?.name ?? "";
      void queryClient.invalidateQueries({ queryKey: ["traffic-policies"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSelectedId(null);
      setDeleteTarget(null);
      addFlash({
        type: "success",
        content: `Deleted traffic policy ${deletedName}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to delete traffic policy",
        content:
          err instanceof ApiError
            ? err.message
            : "Unable to delete traffic policy.",
      });
      setDeleteTarget(null);
    },
  });

  const allItems = useMemo(
    () => policiesQuery.data ?? [],
    [policiesQuery.data],
  );

  const filteredAndSortedItems = useMemo(() => {
    const q = filteringText.trim().toLowerCase();
    const filtered = q
      ? allItems.filter((tp) =>
          [tp.name, tp.id, tp.comment, String(tp.latest_version)]
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : allItems;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "latest_version") {
        cmp = a.latest_version - b.latest_version;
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
    TableProps.ColumnDefinition<TrafficPolicyOut>[]
  >(
    () => [
      {
        id: "name",
        header: "Policy name",
        sortingField: "name",
        isRowHeader: true,
        cell: (tp) => tp.name,
      },
      {
        id: "id",
        header: "ID",
        sortingField: "id",
        cell: (tp) => tp.id,
      },
      {
        id: "latest_version",
        header: "Latest version",
        sortingField: "latest_version",
        cell: (tp) => `v${tp.latest_version}`,
      },
      {
        id: "comment",
        header: "Comment",
        cell: (tp) => tp.comment || "-",
      },
      {
        id: "created_at",
        header: "Created",
        sortingField: "created_at",
        cell: (tp) => formatUtcTimestamp(tp.created_at),
      },
    ],
    [],
  );

  const handleCreateSubmit = () => {
    const nextErrors: PolicyFieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = "Policy name is required.";
    } else if (trimmedName.length > 128) {
      nextErrors.name = "Policy name must be 128 characters or fewer.";
    }

    if (comment.length > 256) {
      nextErrors.comment = "Comment must be 256 characters or fewer.";
    }

    let parsedDoc: Record<string, unknown> | undefined;
    try {
      const parsed: unknown = JSON.parse(documentText);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        nextErrors.document = "Policy document must be a JSON object.";
      } else {
        parsedDoc = parsed as Record<string, unknown>;
      }
    } catch {
      nextErrors.document = "Enter valid JSON for the policy document.";
    }

    if (Object.keys(nextErrors).length > 0 || !parsedDoc) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setCreateError(undefined);
    createMutation.mutate({
      name: trimmedName,
      comment: comment.trim(),
      document: parsedDoc,
    });
  };

  const formattedViewJson = useMemo(() => {
    if (!viewTarget) return "";
    return JSON.stringify(viewTarget.document ?? {}, null, 2);
  }, [viewTarget]);

  const emptyState = useMemo(() => {
    if (policiesQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading traffic policies"
            action={
              <Button onClick={() => void policiesQuery.refetch()}>
                Retry
              </Button>
            }
          >
            {policiesQuery.error instanceof ApiError
              ? policiesQuery.error.message
              : "Unable to load traffic policies."}
          </Alert>
        </Box>
      );
    }

    if (filteringText.trim()) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching traffic policies</Box>
            <Box variant="p" color="text-body-secondary">
              No traffic policies match your filter text.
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
          <Box variant="strong">No traffic policies</Box>
          <Box variant="p" color="text-body-secondary">
            Create a traffic policy to define weighted, latency, failover, or
            geolocation routing rules.
          </Box>
          <Button variant="primary" onClick={openCreateModal}>
            Create traffic policy
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [filteringText, openCreateModal, policiesQuery]);

  return (
    <>
      <Table
        variant="full-page"
        stickyHeader
        selectionType="single"
        trackBy="id"
        items={pageItems}
        columnDefinitions={columnDefinitions}
        loading={policiesQuery.isLoading}
        loadingText="Loading traffic policies"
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
          selectionGroupLabel: "Traffic policy selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Traffic policies",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              policiesQuery.data
                ? `(${filteredAndSortedItems.length})`
                : undefined
            }
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={!selectedItem}
                  onClick={() => {
                    if (selectedItem) {
                      setViewTarget(selectedItem);
                    }
                  }}
                >
                  View JSON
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
                  Create traffic policy
                </Button>
              </SpaceBetween>
            }
          >
            Traffic policies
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
            filteringAriaLabel="Filter traffic policies"
            filteringPlaceholder="Find traffic policies" // UNVERIFIED-UI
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
        visible={viewTarget !== null}
        onDismiss={() => setViewTarget(null)}
        size="large"
        closeAriaLabel="Close modal"
        header={
          viewTarget
            ? `Traffic policy document: ${viewTarget.name}`
            : "Traffic policy document"
        }
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <CopyToClipboard
                variant="button"
                copyButtonText="Copy JSON"
                copyButtonAriaLabel="Copy traffic policy JSON"
                textToCopy={formattedViewJson}
                copySuccessText="Copied JSON"
                copyErrorText="Failed to copy"
              />
              <Button variant="primary" onClick={() => setViewTarget(null)}>
                Close
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        {viewTarget && (
          <SpaceBetween size="m">
            <KeyValuePairs
              columns={3}
              items={[
                { label: "Policy ID", value: viewTarget.id },
                {
                  label: "Latest version",
                  value: `v${viewTarget.latest_version}`,
                },
                { label: "Comment", value: viewTarget.comment || "-" },
              ]}
            />
            <Container header={<Header variant="h3">Policy JSON</Header>}>
              <Box padding={{ vertical: "xxs" }}>
                <pre
                  style={{
                    margin: 0,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    fontFamily:
                      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                    fontSize: "13px",
                    maxHeight: "420px",
                    overflowY: "auto",
                  }}
                >
                  {formattedViewJson}
                </pre>
              </Box>
            </Container>
          </SpaceBetween>
        )}
      </Modal>

      <Modal
        visible={createOpen}
        onDismiss={() => {
          if (!createMutation.isPending) {
            setCreateOpen(false);
          }
        }}
        size="large"
        closeAriaLabel="Close modal"
        header="Create traffic policy"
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
                Create traffic policy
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
                label="Policy name"
                constraintText="Maximum 128 characters."
                errorText={fieldErrors.name}
              >
                <Input
                  value={name}
                  onChange={({ detail }) => {
                    setName(detail.value);
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  placeholder="geo-weighted-api"
                />
              </FormField>

              <FormField
                label="Comment - optional"
                constraintText="Maximum 256 characters."
                errorText={fieldErrors.comment}
              >
                <Input
                  value={comment}
                  onChange={({ detail }) => {
                    setComment(detail.value);
                    setFieldErrors((prev) => ({ ...prev, comment: undefined }));
                  }}
                  placeholder="Describe what this traffic policy routes." // UNVERIFIED-UI
                />
              </FormField>

              <FormField
                label="Policy document (JSON)"
                description="Specify the Route 53 traffic policy JSON definition." // UNVERIFIED-UI
                errorText={fieldErrors.document}
              >
                <Textarea
                  value={documentText}
                  onChange={({ detail }) => {
                    setDocumentText(detail.value);
                    setFieldErrors((prev) => ({
                      ...prev,
                      document: undefined,
                    }));
                  }}
                  rows={12}
                  spellcheck={false}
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
        header="Delete traffic policy"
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
            Deleting a traffic policy removes all versions of this policy
            definition.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete traffic policy{" "}
            <strong>{deleteTarget?.name}</strong> ({deleteTarget?.id})?
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}
