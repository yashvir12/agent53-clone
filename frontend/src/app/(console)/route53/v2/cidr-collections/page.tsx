"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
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
  createCidrCollection,
  deleteCidrCollection,
  listCidrCollections,
  type CidrCollectionCreate,
  type CidrCollectionOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";

type SortField = "name" | "id" | "created_at";

const PAGE_SIZE = 10;
const CIDR_PATTERN = /^[0-9a-fA-F:.]+\/\d{1,3}$/;

function formatUtcTimestamp(iso: string): string {
  if (!iso) return "-";
  return `${iso.slice(0, 19).replace("T", " ")} UTC`;
}

function parseCidrBlocks(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

interface CidrFieldErrors {
  name?: string;
  location_name?: string;
  cidr_blocks?: string;
}

export default function CidrCollectionsPage() {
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
  const [locationName, setLocationName] = useState("");
  const [cidrBlocksText, setCidrBlocksText] = useState("");
  const [fieldErrors, setFieldErrors] = useState<CidrFieldErrors>({});
  const [createError, setCreateError] = useState<string | undefined>();

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<CidrCollectionOut | null>(
    null,
  );

  const openCreateModal = useCallback(() => {
    setName("");
    setLocationName("");
    setCidrBlocksText("");
    setFieldErrors({});
    setCreateError(undefined);
    setCreateOpen(true);
  }, []);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: openCreateModal,
  });

  const cidrQuery = useQuery({
    queryKey: ["cidr-collections"],
    queryFn: listCidrCollections,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CidrCollectionCreate) =>
      createCidrCollection(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["cidr-collections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Created CIDR collection ${created.name}.`, // UNVERIFIED-UI
      });
      setCreateOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const nextErrors: CidrFieldErrors = {};
        let mapped = false;
        for (const f of err.fields ?? []) {
          if (f.field === "name") {
            nextErrors.name = f.message;
            mapped = true;
          } else if (f.field.includes("location_name")) {
            nextErrors.location_name = f.message;
            mapped = true;
          } else if (f.field.includes("cidr_blocks")) {
            nextErrors.cidr_blocks = f.message;
            mapped = true;
          }
        }
        setFieldErrors(nextErrors);
        setCreateError(mapped ? undefined : err.message);
      } else {
        setCreateError("Failed to create CIDR collection.");
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCidrCollection(id),
    onSuccess: () => {
      const deletedName = deleteTarget?.name ?? "";
      void queryClient.invalidateQueries({ queryKey: ["cidr-collections"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSelectedId(null);
      setDeleteTarget(null);
      addFlash({
        type: "success",
        content: `Deleted CIDR collection ${deletedName}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to delete CIDR collection",
        content:
          err instanceof ApiError
            ? err.message
            : "Unable to delete CIDR collection.",
      });
      setDeleteTarget(null);
    },
  });

  const allItems = useMemo(() => cidrQuery.data ?? [], [cidrQuery.data]);

  const filteredAndSortedItems = useMemo(() => {
    const q = filteringText.trim().toLowerCase();
    const filtered = q
      ? allItems.filter((c) => {
          const locText = c.locations
            .map(
              (loc) =>
                `${loc.location_name} ${(loc.cidr_blocks ?? []).join(" ")}`,
            )
            .join(" ");
          return [c.name, c.id, c.arn, locText]
            .join(" ")
            .toLowerCase()
            .includes(q);
        })
      : allItems;

    return [...filtered].sort((a, b) => {
      const cmp = String(a[sortField]).localeCompare(String(b[sortField]));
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
    TableProps.ColumnDefinition<CidrCollectionOut>[]
  >(
    () => [
      {
        id: "name",
        header: "Name",
        sortingField: "name",
        isRowHeader: true,
        cell: (c) => c.name,
      },
      {
        id: "id",
        header: "Collection ID",
        sortingField: "id",
        cell: (c) => c.id,
      },
      {
        id: "arn",
        header: "ARN",
        cell: (c) => (
          <CopyToClipboard
            variant="inline"
            textToCopy={c.arn}
            copyButtonAriaLabel={`Copy ARN for ${c.name}`}
            copySuccessText="Copied"
            copyErrorText="Failed to copy"
          />
        ),
      },
      {
        id: "locations",
        header: "Locations & CIDR blocks",
        cell: (c) =>
          c.locations.length > 0 ? (
            <SpaceBetween size="xxxs">
              {c.locations.map((loc, idx) => (
                <div key={`${loc.location_name}-${idx}`}>
                  <strong>{loc.location_name}:</strong>{" "}
                  {(loc.cidr_blocks ?? []).join(", ") || "-"}
                </div>
              ))}
            </SpaceBetween>
          ) : (
            "-"
          ),
      },
      {
        id: "created_at",
        header: "Created",
        sortingField: "created_at",
        cell: (c) => formatUtcTimestamp(c.created_at),
      },
    ],
    [],
  );

  const handleCreateSubmit = () => {
    const nextErrors: CidrFieldErrors = {};
    const trimmedName = name.trim();
    const trimmedLocation = locationName.trim();
    const parsedBlocks = parseCidrBlocks(cidrBlocksText);

    if (!trimmedName) {
      nextErrors.name = "Collection name is required.";
    } else if (trimmedName.length > 128) {
      nextErrors.name = "Collection name must be 128 characters or fewer.";
    }

    if (!trimmedLocation) {
      nextErrors.location_name = "Location name is required.";
    } else if (trimmedLocation.length > 64) {
      nextErrors.location_name =
        "Location name must be 64 characters or fewer.";
    }

    if (parsedBlocks.length === 0) {
      nextErrors.cidr_blocks =
        "Enter at least one CIDR block (for example, 192.0.2.0/24).";
    } else {
      const invalid = parsedBlocks.find((b) => !CIDR_PATTERN.test(b));
      if (invalid) {
        nextErrors.cidr_blocks = `Invalid CIDR block "${invalid}". Use CIDR notation like 192.0.2.0/24.`;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setCreateError(undefined);
    createMutation.mutate({
      name: trimmedName,
      locations: [
        {
          location_name: trimmedLocation,
          cidr_blocks: parsedBlocks,
        },
      ],
    });
  };

  const emptyState = useMemo(() => {
    if (cidrQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading CIDR collections"
            action={
              <Button onClick={() => void cidrQuery.refetch()}>Retry</Button>
            }
          >
            {cidrQuery.error instanceof ApiError
              ? cidrQuery.error.message
              : "Unable to load CIDR collections."}
          </Alert>
        </Box>
      );
    }

    if (filteringText.trim()) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching CIDR collections</Box>
            <Box variant="p" color="text-body-secondary">
              No CIDR collections match your filter text.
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
          <Box variant="strong">No CIDR collections</Box>
          <Box variant="p" color="text-body-secondary">
            Create a CIDR collection to map IP ranges to named locations for
            IP-based DNS routing.
          </Box>
          <Button variant="primary" onClick={openCreateModal}>
            Create CIDR collection
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [cidrQuery, filteringText, openCreateModal]);

  return (
    <>
      <Table
        variant="full-page"
        stickyHeader
        selectionType="single"
        trackBy="id"
        items={pageItems}
        columnDefinitions={columnDefinitions}
        loading={cidrQuery.isLoading}
        loadingText="Loading CIDR collections"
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
          selectionGroupLabel: "CIDR collection selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "CIDR collections",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              cidrQuery.data ? `(${filteredAndSortedItems.length})` : undefined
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
                  Create CIDR collection
                </Button>
              </SpaceBetween>
            }
          >
            CIDR collections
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
            filteringAriaLabel="Filter CIDR collections"
            filteringPlaceholder="Find CIDR collections" // UNVERIFIED-UI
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
        header="Create CIDR collection"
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
                Create CIDR collection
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
                label="Collection name"
                constraintText="Maximum 128 characters."
                errorText={fieldErrors.name}
              >
                <Input
                  value={name}
                  onChange={({ detail }) => {
                    setName(detail.value);
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  placeholder="office-and-cdn-cidrs"
                />
              </FormField>

              <FormField
                label="Location name"
                constraintText="Maximum 64 characters."
                errorText={fieldErrors.location_name}
              >
                <Input
                  value={locationName}
                  onChange={({ detail }) => {
                    setLocationName(detail.value);
                    setFieldErrors((prev) => ({
                      ...prev,
                      location_name: undefined,
                    }));
                  }}
                  placeholder="us-east-office"
                />
              </FormField>

              <FormField
                label="CIDR blocks"
                description="Enter one or more IPv4 or IPv6 CIDR blocks separated by commas or new lines." // UNVERIFIED-UI
                errorText={fieldErrors.cidr_blocks}
              >
                <Textarea
                  value={cidrBlocksText}
                  onChange={({ detail }) => {
                    setCidrBlocksText(detail.value);
                    setFieldErrors((prev) => ({
                      ...prev,
                      cidr_blocks: undefined,
                    }));
                  }}
                  rows={4}
                  placeholder={"192.0.2.0/24\n198.51.100.0/24"}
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
        header="Delete CIDR collection"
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
            Deleting a CIDR collection cannot be undone.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete CIDR collection{" "}
            <strong>{deleteTarget?.name}</strong> ({deleteTarget?.id})?
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}
