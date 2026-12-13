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
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter, {
  type TextFilterProps,
} from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import { ApiError } from "@/lib/api";
import {
  createProfile,
  deleteProfile,
  listProfiles,
  type Route53ProfileCreate,
  type Route53ProfileOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";

type SortField =
  | "id"
  | "name"
  | "status"
  | "vpc_count"
  | "resource_count"
  | "created_at";

const PAGE_SIZE = 10;

function formatUtcTimestamp(iso: string): string {
  if (!iso) return "-";
  return `${iso.slice(0, 19).replace("T", " ")} UTC`;
}

interface ProfileFieldErrors {
  name?: string;
  description?: string;
  vpc_count?: string;
  resource_count?: string;
}

export default function ProfilesPage() {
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
  const [description, setDescription] = useState("");
  const [vpcCount, setVpcCount] = useState("0");
  const [resourceCount, setResourceCount] = useState("0");
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [createError, setCreateError] = useState<string | undefined>();

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<Route53ProfileOut | null>(
    null,
  );

  const openCreateModal = useCallback(() => {
    setName("");
    setDescription("");
    setVpcCount("0");
    setResourceCount("0");
    setFieldErrors({});
    setCreateError(undefined);
    setCreateOpen(true);
  }, []);

  useRegisterShellPage({
    contentType: "table",
    onFocusFilter: () => filterRef.current?.focus(),
    onCreate: openCreateModal,
  });

  const profilesQuery = useQuery({
    queryKey: ["profiles"],
    queryFn: listProfiles,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Route53ProfileCreate) => createProfile(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Created Route 53 profile ${created.name}.`, // UNVERIFIED-UI
      });
      setCreateOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const nextErrors: ProfileFieldErrors = {};
        let mapped = false;
        for (const f of err.fields ?? []) {
          if (
            f.field === "name" ||
            f.field === "description" ||
            f.field === "vpc_count" ||
            f.field === "resource_count"
          ) {
            nextErrors[f.field] = f.message;
            mapped = true;
          }
        }
        setFieldErrors(nextErrors);
        setCreateError(mapped ? undefined : err.message);
      } else {
        setCreateError("Failed to create Route 53 profile.");
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProfile(id),
    onSuccess: () => {
      const deletedName = deleteTarget?.name ?? "";
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSelectedId(null);
      setDeleteTarget(null);
      addFlash({
        type: "success",
        content: `Deleted Route 53 profile ${deletedName}.`, // UNVERIFIED-UI
      });
    },
    onError: (err) => {
      addFlash({
        type: "error",
        header: "Failed to delete profile",
        content:
          err instanceof ApiError ? err.message : "Unable to delete profile.",
      });
      setDeleteTarget(null);
    },
  });

  const allItems = useMemo(
    () => profilesQuery.data ?? [],
    [profilesQuery.data],
  );

  const filteredAndSortedItems = useMemo(() => {
    const q = filteringText.trim().toLowerCase();
    const filtered = q
      ? allItems.filter((p) =>
          [p.id, p.name, p.status, p.description]
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : allItems;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "vpc_count" || sortField === "resource_count") {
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
    TableProps.ColumnDefinition<Route53ProfileOut>[]
  >(
    () => [
      {
        id: "id",
        header: "Profile ID",
        sortingField: "id",
        cell: (p) => p.id,
      },
      {
        id: "name",
        header: "Name",
        sortingField: "name",
        isRowHeader: true,
        cell: (p) => p.name,
      },
      {
        id: "status",
        header: "Status",
        sortingField: "status",
        cell: (p) => (
          <StatusIndicator
            type={p.status === "COMPLETE" ? "success" : "in-progress"}
          >
            {p.status}
          </StatusIndicator>
        ),
      },
      {
        id: "vpc_count",
        header: "VPCs associated",
        sortingField: "vpc_count",
        cell: (p) => p.vpc_count,
      },
      {
        id: "resource_count",
        header: "Resources associated",
        sortingField: "resource_count",
        cell: (p) => p.resource_count,
      },
      {
        id: "description",
        header: "Description",
        cell: (p) => p.description || "-",
      },
      {
        id: "created_at",
        header: "Created",
        sortingField: "created_at",
        cell: (p) => formatUtcTimestamp(p.created_at),
      },
    ],
    [],
  );

  const handleCreateSubmit = () => {
    const nextErrors: ProfileFieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = "Profile name is required.";
    } else if (trimmedName.length > 128) {
      nextErrors.name = "Profile name must be 128 characters or fewer.";
    }

    if (description.length > 256) {
      nextErrors.description = "Description must be 256 characters or fewer.";
    }

    const parsedVpcs = Number(vpcCount);
    if (!Number.isInteger(parsedVpcs) || parsedVpcs < 0 || parsedVpcs > 100) {
      nextErrors.vpc_count =
        "VPCs associated must be an integer between 0 and 100.";
    }

    const parsedResources = Number(resourceCount);
    if (
      !Number.isInteger(parsedResources) ||
      parsedResources < 0 ||
      parsedResources > 1000
    ) {
      nextErrors.resource_count =
        "Resources associated must be an integer between 0 and 1000.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setCreateError(undefined);
    createMutation.mutate({
      name: trimmedName,
      description: description.trim(),
      vpc_count: parsedVpcs,
      resource_count: parsedResources,
    });
  };

  const emptyState = useMemo(() => {
    if (profilesQuery.isError) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center">
          <Alert
            type="error"
            header="Error loading Route 53 profiles"
            action={
              <Button onClick={() => void profilesQuery.refetch()}>
                Retry
              </Button>
            }
          >
            {profilesQuery.error instanceof ApiError
              ? profilesQuery.error.message
              : "Unable to load Route 53 profiles."}
          </Alert>
        </Box>
      );
    }

    if (filteringText.trim()) {
      return (
        <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
          <SpaceBetween size="m">
            <Box variant="strong">No matching profiles</Box>
            <Box variant="p" color="text-body-secondary">
              No Route 53 profiles match your filter text.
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
          <Box variant="strong">No Route 53 profiles</Box>
          <Box variant="p" color="text-body-secondary">
            Create a profile to standardize DNS configurations across VPCs.
          </Box>
          <Button variant="primary" onClick={openCreateModal}>
            Create profile
          </Button>
        </SpaceBetween>
      </Box>
    );
  }, [filteringText, openCreateModal, profilesQuery]);

  return (
    <>
      <Table
        variant="full-page"
        stickyHeader
        selectionType="single"
        trackBy="id"
        items={pageItems}
        columnDefinitions={columnDefinitions}
        loading={profilesQuery.isLoading}
        loadingText="Loading profiles"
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
          selectionGroupLabel: "Profile selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Route 53 profiles",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={
              profilesQuery.data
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
                  Create profile
                </Button>
              </SpaceBetween>
            }
          >
            Profiles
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
            filteringAriaLabel="Filter profiles"
            filteringPlaceholder="Find profiles" // UNVERIFIED-UI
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
        header="Create profile"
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
                Create profile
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
                label="Profile name"
                constraintText="Maximum 128 characters."
                errorText={fieldErrors.name}
              >
                <Input
                  value={name}
                  onChange={({ detail }) => {
                    setName(detail.value);
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  placeholder="corp-baseline-profile"
                />
              </FormField>

              <FormField
                label="Description - optional"
                constraintText="Maximum 256 characters."
                errorText={fieldErrors.description}
              >
                <Textarea
                  value={description}
                  onChange={({ detail }) => {
                    setDescription(detail.value);
                    setFieldErrors((prev) => ({
                      ...prev,
                      description: undefined,
                    }));
                  }}
                  rows={3}
                  placeholder="Describe the DNS settings and resource associations for this profile." // UNVERIFIED-UI
                />
              </FormField>

              <ColumnLayout columns={2}>
                <FormField
                  label="VPCs associated"
                  constraintText="0 to 100"
                  errorText={fieldErrors.vpc_count}
                >
                  <Input
                    type="number"
                    value={vpcCount}
                    onChange={({ detail }) => {
                      setVpcCount(detail.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        vpc_count: undefined,
                      }));
                    }}
                  />
                </FormField>

                <FormField
                  label="Resources associated"
                  constraintText="0 to 1000"
                  errorText={fieldErrors.resource_count}
                >
                  <Input
                    type="number"
                    value={resourceCount}
                    onChange={({ detail }) => {
                      setResourceCount(detail.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        resource_count: undefined,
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
        header="Delete profile"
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
            Deleting a Route 53 profile removes its configuration from this
            account.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete profile{" "}
            <strong>{deleteTarget?.name}</strong> ({deleteTarget?.id})?
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}
