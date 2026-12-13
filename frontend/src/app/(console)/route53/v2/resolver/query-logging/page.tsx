"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ContentLayout from "@cloudscape-design/components/content-layout";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter from "@cloudscape-design/components/text-filter";
import { ApiError } from "@/lib/api";
import {
  createResolverQueryLog,
  deleteResolverQueryLog,
  listResolverQueryLogs,
  type ResolverQueryLogOut,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";
import { listVpcs } from "@/lib/zones-api";

const PAGE_SIZE = 20;

const DEST_OPTIONS: SelectProps.Option[] = [
  { label: "CloudWatch Logs log group", value: "CLOUDWATCH_LOGS" },
  { label: "Amazon S3 bucket", value: "S3" },
  { label: "Kinesis Data Firehose delivery stream", value: "KINESIS_DATA_FIREHOSE" },
];

export default function ResolverQueryLoggingPage() {
  const queryClient = useQueryClient();
  const [filterText, setFilterText] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ResolverQueryLogOut[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [name, setName] = useState("");
  const [destType, setDestType] = useState<
    "CLOUDWATCH_LOGS" | "S3" | "KINESIS_DATA_FIREHOSE"
  >("CLOUDWATCH_LOGS");
  const [destArn, setDestArn] = useState(
    "arn:aws:logs:us-east-1:123456789012:log-group:/aws/route53/query-logs",
  );
  const [vpcId, setVpcId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | undefined>();

  const logsQuery = useQuery({
    queryKey: ["resolver", "query-logging"],
    queryFn: listResolverQueryLogs,
  });

  const vpcsQuery = useQuery({
    queryKey: ["meta", "vpcs"],
    queryFn: listVpcs,
  });

  const vpcOptions = useMemo<SelectProps.Option[]>(() => {
    return (vpcsQuery.data ?? []).map((v) => ({
      value: v.vpc_id,
      label: `${v.vpc_id} (${v.region}) - ${v.name}`,
    }));
  }, [vpcsQuery.data]);

  const createMutation = useMutation({
    mutationFn: () =>
      createResolverQueryLog({
        name: name.trim(),
        destination_type: destType,
        destination_arn: destArn.trim(),
        vpc_id: vpcId || (vpcOptions[0]?.value ?? "vpc-0a1b2c3d4e5f60001"),
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: ["resolver", "query-logging"],
      });
      addFlash({
        type: "success",
        content: `Created query logging configuration ${created.name} (${created.id}).`,
      });
      setCreateOpen(false);
      setName("");
      setFormError(undefined);
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiError
          ? err.message
          : "Failed to create query logging configuration.",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteResolverQueryLog(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["resolver", "query-logging"],
      });
      addFlash({
        type: "success",
        content: `Deleted query logging configuration ${selected[0]?.name ?? ""}.`,
      });
      setSelected([]);
      setDeleteOpen(false);
    },
    onError: (err) => {
      addFlash({
        type: "error",
        content:
          err instanceof ApiError
            ? err.message
            : "Failed to delete query logging configuration.",
      });
      setDeleteOpen(false);
    },
  });

  const filteredItems = useMemo(() => {
    const items = logsQuery.data ?? [];
    const q = filterText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.destination_arn.toLowerCase().includes(q) ||
        item.vpc_id.toLowerCase().includes(q),
    );
  }, [filterText, logsQuery.data]);

  const pagesCount = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const pagedItems = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const columns: TableProps.ColumnDefinition<ResolverQueryLogOut>[] = [
    {
      id: "name",
      header: "Configuration name",
      cell: (item) => item.name,
      isRowHeader: true,
    },
    { id: "id", header: "ID", cell: (item) => item.id },
    {
      id: "destType",
      header: "Destination type",
      cell: (item) => item.destination_type,
    },
    {
      id: "destArn",
      header: "Destination ARN",
      cell: (item) => item.destination_arn,
    },
    { id: "vpc", header: "Associated VPC", cell: (item) => item.vpc_id },
    {
      id: "status",
      header: "Status",
      cell: (item) => (
        <StatusIndicator type="success">{item.status}</StatusIndicator>
      ),
    },
  ];

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Log DNS queries originating from your Amazon VPCs to CloudWatch Logs, S3, or Kinesis Data Firehose."
        >
          Resolver query logging
        </Header>
      }
    >
      <Table
        selectionType="single"
        trackBy="id"
        items={pagedItems}
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected([...detail.selectedItems])}
        loading={logsQuery.isLoading}
        loadingText="Loading query logging configurations"
        columnDefinitions={columns}
        ariaLabels={{
          selectionGroupLabel: "Query logging configuration selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Query logging configurations",
        }}
        header={
          <Header
            counter={`(${filteredItems.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={selected.length !== 1}
                  onClick={() => setDeleteOpen(true)}
                >
                  Delete
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setFormError(undefined);
                    if (!vpcId && vpcOptions.length > 0) {
                      setVpcId(vpcOptions[0].value ?? null);
                    }
                    setCreateOpen(true);
                  }}
                >
                  Configure query logging
                </Button>
              </SpaceBetween>
            }
          >
            Query logging configurations
          </Header>
        }
        filter={
          <TextFilter
            filteringText={filterText}
            filteringPlaceholder="Find query logging configurations"
            filteringAriaLabel="Find query logging configurations"
            onChange={({ detail }) => {
              setFilterText(detail.filteringText);
              setPage(1);
            }}
          />
        }
        pagination={
          <Pagination
            currentPageIndex={page}
            pagesCount={pagesCount}
            onChange={({ detail }) => setPage(detail.currentPageIndex)}
            ariaLabels={{
              nextPageLabel: "Next page",
              previousPageLabel: "Previous page",
              pageLabel: (n) => `Page ${n}`,
            }}
          />
        }
        empty={
          <Box textAlign="center" color="inherit" padding="l">
            <SpaceBetween size="m">
              <Box variant="strong">No query logging configurations</Box>
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                Configure query logging
              </Button>
            </SpaceBetween>
          </Box>
        }
      />

      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Configure query logging"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={createMutation.isPending}
                disabled={!name.trim() || !destArn.trim()}
                onClick={() => createMutation.mutate()}
              >
                Create
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {formError && <Alert type="error">{formError}</Alert>}
          <FormField label="Name">
            <Input
              value={name}
              onChange={({ detail }) => setName(detail.value)}
              placeholder="prod-vpc-dns-logs"
            />
          </FormField>
          <FormField label="Query logs destination">
            <Select
              selectedOption={
                DEST_OPTIONS.find((o) => o.value === destType) ?? DEST_OPTIONS[0]
              }
              options={DEST_OPTIONS}
              onChange={({ detail }) =>
                setDestType(
                  detail.selectedOption.value as
                    | "CLOUDWATCH_LOGS"
                    | "S3"
                    | "KINESIS_DATA_FIREHOSE",
                )
              }
            />
          </FormField>
          <FormField label="Destination ARN">
            <Input
              value={destArn}
              onChange={({ detail }) => setDestArn(detail.value)}
            />
          </FormField>
          <FormField label="VPC to log">
            <Select
              selectedOption={
                vpcOptions.find((o) => o.value === vpcId) ?? null
              }
              options={vpcOptions}
              placeholder="Select a VPC"
              onChange={({ detail }) =>
                setVpcId(detail.selectedOption.value ?? null)
              }
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={deleteOpen && selected.length === 1}
        onDismiss={() => setDeleteOpen(false)}
        header="Delete query logging configuration"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={deleteMutation.isPending}
                onClick={() => {
                  if (selected[0]) deleteMutation.mutate(selected[0].id);
                }}
              >
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <Box variant="p">
          Are you sure you want to delete query logging configuration{" "}
          <strong>{selected[0]?.name}</strong> ({selected[0]?.id})?
        </Box>
      </Modal>
    </ContentLayout>
  );
}
