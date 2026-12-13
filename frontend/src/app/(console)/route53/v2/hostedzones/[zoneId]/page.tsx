"use client";

import { use, useCallback, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import type { PropertyFilterProps } from "@cloudscape-design/components/property-filter";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { ImportZoneModal } from "@/components/records/ImportZoneModal";
import { RecordsTable } from "@/components/records/RecordsTable";
import { ManageTagsModal } from "@/components/zones/ManageTagsModal";
import { ZoneDnssecTab } from "@/components/zones/ZoneDnssecTab";
import { ApiError, apiFetch } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import { useRegisterShellPage } from "@/lib/shell-context";
import type { HostedZoneDetail, TagItem } from "@/types/route53";

interface HostedZoneDetailPageProps {
  params: Promise<{ zoneId: string }>;
}

const TAG_COLUMNS: TableProps.ColumnDefinition<TagItem>[] = [
  {
    id: "key",
    header: "Key",
    cell: (item) => item.key,
    isRowHeader: true,
  },
  {
    id: "value",
    header: "Value",
    cell: (item) => item.value || "-",
  },
];

export default function HostedZoneDetailPage({
  params,
}: HostedZoneDetailPageProps) {
  const { zoneId } = use(params);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const filterRef = useRef<PropertyFilterProps.Ref | null>(null);

  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [zoneInfoOpen, setZoneInfoOpen] = useState(false);
  const [deleteZoneOpen, setDeleteZoneOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [testRecordOpen, setTestRecordOpen] = useState(false);
  const [queryLoggingOpen, setQueryLoggingOpen] = useState(false);
  const [manageTagsOpen, setManageTagsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const rawTab = searchParams.get("tab");
  const activeTabId =
    rawTab === "dnssec" || rawTab === "tags" ? rawTab : "records";

  const zoneQuery = useQuery({
    queryKey: ["hostedzone", zoneId],
    queryFn: () =>
      apiFetch<HostedZoneDetail>(
        `/api/v1/hostedzones/${encodeURIComponent(zoneId)}`,
      ),
  });

  const zone = zoneQuery.data;

  useRegisterShellPage({
    breadcrumbs: [
      { text: "Route 53", href: "/route53/v2/hostedzones" },
      { text: "Hosted zones", href: "/route53/v2/hostedzones" },
      {
        text: zone?.name ?? zoneId,
        href: `/route53/v2/hostedzones/${encodeURIComponent(zoneId)}`,
      },
    ],
    onFocusFilter:
      activeTabId === "records"
        ? () => filterRef.current?.focus()
        : undefined,
    onCreate: () =>
      router.push(
        `/route53/v2/hostedzones/${encodeURIComponent(zoneId)}/records/create`,
      ),
  });

  const deleteZoneMutation = useMutation({
    mutationFn: () =>
      apiFetch<void>(`/api/v1/hostedzones/${encodeURIComponent(zoneId)}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully deleted hosted zone ${zone?.name ?? zoneId}`, // UNVERIFIED-UI
      });
      setDeleteZoneOpen(false);
      router.push("/route53/v2/hostedzones");
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to delete hosted zone.";
      addFlash({
        type: "error",
        header: zone
          ? `Failed to delete hosted zone ${zone.name}`
          : "Failed to delete hosted zone",
        content: message,
      });
      setDeleteZoneOpen(false);
    },
  });

  const handleTabChange = useCallback(
    (nextTabId: string) => {
      const sp = new URLSearchParams(searchParams.toString());
      sp.set("tab", nextTabId);
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const detailItems = useMemo<KeyValuePairsProps.Item[]>(() => {
    if (!zone) {
      return [];
    }

    const baseItems: KeyValuePairsProps.Pair[] = [
      {
        label: "Hosted zone name",
        value: zone.name,
      },
      {
        label: "Hosted zone ID",
        value: (
          <CopyToClipboard
            variant="inline"
            textToCopy={zone.id}
            copyButtonAriaLabel="Copy hosted zone ID"
            copySuccessText="Copied"
            copyErrorText="Failed to copy"
          />
        ),
      },
      {
        label: "Type",
        value: zone.is_private
          ? "Private hosted zone"
          : "Public hosted zone",
      },
      {
        label: "Record count",
        value: String(zone.record_count),
      },
      {
        label: "Description",
        value: zone.comment || "-",
      },
      {
        label: "Name servers",
        value:
          zone.name_servers.length > 0 ? (
            <SpaceBetween size="xxxs">
              {zone.name_servers.map((ns) => (
                <CopyToClipboard
                  key={ns}
                  variant="inline"
                  textToCopy={ns}
                  copyButtonAriaLabel={`Copy name server ${ns}`}
                  copySuccessText="Copied"
                  copyErrorText="Failed to copy"
                />
              ))}
            </SpaceBetween>
          ) : (
            "-"
          ),
      },
    ];

    if (zone.is_private) {
      baseItems.push({
        label: "Associated VPCs",
        value:
          zone.vpcs.length > 0 ? (
            <SpaceBetween size="xxxs">
              {zone.vpcs.map((vpc) => (
                <div key={vpc.vpc_id}>
                  {vpc.vpc_id} ({vpc.region})
                </div>
              ))}
            </SpaceBetween>
          ) : (
            "-"
          ),
      });
    }

    return baseItems;
  }, [zone]);

  if (zoneQuery.isLoading) {
    return (
      <ContentLayout header={<Header variant="h1">{zoneId}</Header>}>
        <Container>
          <StatusIndicator type="loading">
            Loading hosted zone details
          </StatusIndicator>
        </Container>
      </ContentLayout>
    );
  }

  if (zoneQuery.isError || !zone) {
    const errorMessage =
      zoneQuery.error instanceof ApiError
        ? zoneQuery.error.message
        : "Unable to load hosted zone.";
    return (
      <ContentLayout header={<Header variant="h1">{zoneId}</Header>}>
        <Alert
          type="error"
          header="Error loading hosted zone"
          action={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={() => void zoneQuery.refetch()}>Retry</Button>
              <Button
                variant="primary"
                onClick={() => router.push("/route53/v2/hostedzones")}
              >
                Back to hosted zones
              </Button>
            </SpaceBetween>
          }
        >
          {errorMessage}
        </Alert>
      </ContentLayout>
    );
  }

  const tabs: TabsProps.Tab[] = [
    {
      id: "records",
      label: `Records (${zone.record_count})`,
      content: (
        <RecordsTable
          zoneId={zone.id}
          zoneName={zone.name}
          onImportClick={() => setImportOpen(true)}
          filterRef={filterRef}
        />
      ),
    },
    {
      id: "dnssec",
      label: "DNSSEC signing",
      content: <ZoneDnssecTab zoneId={zone.id} zoneName={zone.name} />,
    },
    {
      id: "tags",
      label: `Hosted zone tags (${zone.tags.length})`,
      content: (
        <Table
          trackBy="key"
          items={zone.tags}
          columnDefinitions={TAG_COLUMNS}
          header={
            <Header
              variant="h2"
              counter={`(${zone.tags.length})`}
              actions={
                <Button onClick={() => setManageTagsOpen(true)}>
                  Manage tags
                </Button>
              }
            >
              Hosted zone tags
            </Header>
          }
          empty={
            <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
              <SpaceBetween size="m">
                <Box variant="strong">No tags</Box>
                <Box variant="p" color="text-body-secondary">
                  No tags are associated with this hosted zone.
                </Box>
                <Button onClick={() => setManageTagsOpen(true)}>
                  Manage tags
                </Button>
              </SpaceBetween>
            </Box>
          }
        />
      ),
    },
  ];

  const canDeleteZone =
    deleteConfirmText === "delete" && !deleteZoneMutation.isPending;

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          info={
            <Link variant="info" onFollow={() => setZoneInfoOpen(true)}>
              Info
            </Link>
          }
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                onClick={() => {
                  setDeleteConfirmText("");
                  setDeleteZoneOpen(true);
                }}
              >
                Delete zone
              </Button>
              <Button onClick={() => setTestRecordOpen(true)}>
                Test record
              </Button>
              <Button onClick={() => setQueryLoggingOpen(true)}>
                Configure query logging
              </Button>
            </SpaceBetween>
          }
        >
          {zone.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <ExpandableSection
          variant="container"
          headerText="Hosted zone details"
          expanded={detailsExpanded}
          onChange={({ detail }) => setDetailsExpanded(detail.expanded)}
        >
          <KeyValuePairs columns={3} items={detailItems} />
        </ExpandableSection>

        <Tabs
          activeTabId={activeTabId}
          onChange={({ detail }) => handleTabChange(detail.activeTabId)}
          tabs={tabs}
          i18nStrings={{
            scrollLeftAriaLabel: "Scroll tabs left",
            scrollRightAriaLabel: "Scroll tabs right",
          }}
        />
      </SpaceBetween>

      {/* Delete zone confirmation modal */}
      <Modal
        visible={deleteZoneOpen}
        onDismiss={() => setDeleteZoneOpen(false)}
        header="Delete hosted zone"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setDeleteZoneOpen(false)}
                disabled={deleteZoneMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!canDeleteZone}
                loading={deleteZoneMutation.isPending}
                onClick={() => deleteZoneMutation.mutate()}
              >
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Alert type="warning">
            Deleting a hosted zone is irreversible. A hosted zone can only be
            deleted if it contains no records other than the default apex NS and
            SOA records.
          </Alert>
          <Box variant="p">
            Are you sure you want to delete hosted zone{" "}
            <strong>{zone.name}</strong> ({zone.id})?
          </Box>
          <FormField
            label="To confirm the deletion, type delete in the field." // UNVERIFIED-UI
          >
            <Input
              value={deleteConfirmText}
              onChange={({ detail }) => setDeleteConfirmText(detail.value)}
              placeholder="delete"
              ariaLabel="Confirmation input"
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      {/* Info modal for hosted zone header */}
      <Modal
        visible={zoneInfoOpen}
        onDismiss={() => setZoneInfoOpen(false)}
        header="Hosted zone"
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setZoneInfoOpen(false)}>
              Close
            </Button>
          </Box>
        }
      >
        <Box variant="p">
          A hosted zone represents a collection of DNS records managed together
          under a single domain name. Expand{" "}
          <strong>Hosted zone details</strong> to view and copy the assigned
          name servers or hosted zone ID.
        </Box>
      </Modal>

      {/* Mock Test record modal */}
      <Modal
        visible={testRecordOpen}
        onDismiss={() => setTestRecordOpen(false)}
        header="Test record" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setTestRecordOpen(false)}>
              Close
            </Button>
          </Box>
        }
      >
        <Alert type="info" header="DNS resolution is mocked">
          This demo console stores and validates DNS records in SQLite without
          publishing to authoritative DNS servers. Live DNS query testing is not
          available.
        </Alert>
      </Modal>

      {/* Mock Configure query logging modal */}
      <Modal
        visible={queryLoggingOpen}
        onDismiss={() => setQueryLoggingOpen(false)}
        header="Configure query logging" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <Button
              variant="primary"
              onClick={() => setQueryLoggingOpen(false)}
            >
              Close
            </Button>
          </Box>
        }
      >
        <Alert type="info" header="Query logging is mocked">
          CloudWatch Logs query logging configuration is mocked in this demo
          console and is not connected to live DNS resolvers.
        </Alert>
      </Modal>

      {manageTagsOpen && (
        <ManageTagsModal
          zoneId={zone.id}
          initialTags={zone.tags}
          visible={manageTagsOpen}
          onDismiss={() => setManageTagsOpen(false)}
        />
      )}

      <ImportZoneModal
        zoneId={zone.id}
        zoneName={zone.name}
        visible={importOpen}
        onDismiss={() => setImportOpen(false)}
        onImported={() => {
          void queryClient.invalidateQueries({ queryKey: ["records", zoneId] });
          void queryClient.invalidateQueries({
            queryKey: ["hostedzone", zoneId],
          });
          void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
        }}
      />
    </ContentLayout>
  );
}
