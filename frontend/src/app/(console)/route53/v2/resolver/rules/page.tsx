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
import Textarea from "@cloudscape-design/components/textarea";
import { ApiError } from "@/lib/api";
import {
  createResolverRule,
  deleteResolverRule,
  listResolverEndpoints,
  listResolverRules,
  type ResolverRuleOut,
  type ResolverTargetIp,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";

const PAGE_SIZE = 20;

const RULE_TYPE_OPTIONS: SelectProps.Option[] = [
  { label: "FORWARD", value: "FORWARD", description: "Forward DNS queries to target IP addresses" },
  { label: "SYSTEM", value: "SYSTEM", description: "Override forwarding rules for a domain" },
];

function parseTargetIps(raw: string): ResolverTargetIp[] {
  return raw
    .split(/\r?\n|,/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((entry) => {
      const [ip, portStr] = entry.split(":");
      const port = portStr ? Number.parseInt(portStr, 10) : 53;
      return {
        ip: (ip ?? "").trim(),
        port: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : 53,
      };
    })
    .filter((item) => item.ip.length > 0);
}

export default function ResolverRulesPage() {
  const queryClient = useQueryClient();
  const [filterText, setFilterText] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ResolverRuleOut[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [name, setName] = useState("");
  const [domainName, setDomainName] = useState("");
  const [ruleType, setRuleType] = useState<"FORWARD" | "SYSTEM">("FORWARD");
  const [outboundEndpointId, setOutboundEndpointId] = useState<string | null>(null);
  const [targetIpsText, setTargetIpsText] = useState("10.0.1.53:53");
  const [formError, setFormError] = useState<string | undefined>();

  const rulesQuery = useQuery({
    queryKey: ["resolver", "rules"],
    queryFn: listResolverRules,
  });

  const outboundQuery = useQuery({
    queryKey: ["resolver", "endpoints", "OUTBOUND"],
    queryFn: () => listResolverEndpoints("OUTBOUND"),
  });

  const outboundOptions = useMemo<SelectProps.Option[]>(() => {
    return (outboundQuery.data ?? []).map((ep) => ({
      value: ep.id,
      label: `${ep.name} (${ep.id})`,
      description: `${ep.vpc_id} · ${ep.region}`,
    }));
  }, [outboundQuery.data]);

  const createMutation = useMutation({
    mutationFn: () =>
      createResolverRule({
        name: name.trim(),
        domain_name: domainName.trim(),
        rule_type: ruleType,
        outbound_endpoint_id: ruleType === "FORWARD" ? outboundEndpointId : null,
        target_ips: ruleType === "FORWARD" ? parseTargetIps(targetIpsText) : [],
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["resolver", "rules"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Created resolver rule ${created.name} (${created.id}).`,
      });
      setCreateOpen(false);
      setName("");
      setDomainName("");
      setTargetIpsText("10.0.1.53:53");
      setFormError(undefined);
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to create resolver rule.",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteResolverRule(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["resolver", "rules"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      addFlash({
        type: "success",
        content: `Deleted resolver rule ${selected[0]?.name ?? ""}.`,
      });
      setSelected([]);
      setDeleteOpen(false);
    },
    onError: (err) => {
      addFlash({
        type: "error",
        content:
          err instanceof ApiError ? err.message : "Failed to delete resolver rule.",
      });
      setDeleteOpen(false);
    },
  });

  const filteredItems = useMemo(() => {
    const items = rulesQuery.data ?? [];
    const q = filterText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.domain_name.toLowerCase().includes(q) ||
        item.rule_type.toLowerCase().includes(q),
    );
  }, [filterText, rulesQuery.data]);

  const pagesCount = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const pagedItems = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const columns: TableProps.ColumnDefinition<ResolverRuleOut>[] = [
    {
      id: "name",
      header: "Rule name",
      cell: (item) => item.name,
      isRowHeader: true,
    },
    { id: "id", header: "Rule ID", cell: (item) => item.id },
    { id: "domain", header: "Domain name", cell: (item) => item.domain_name },
    { id: "type", header: "Rule type", cell: (item) => item.rule_type },
    {
      id: "targets",
      header: "Target IP addresses",
      cell: (item) =>
        item.target_ips.length === 0
          ? "-"
          : item.target_ips.map((t) => `${t.ip}:${t.port}`).join(", "),
    },
    {
      id: "endpoint",
      header: "Outbound endpoint",
      cell: (item) => item.outbound_endpoint_id || "-",
    },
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
          description="Forward DNS queries from your VPCs to on-premises or external DNS resolvers."
        >
          Resolver rules
        </Header>
      }
    >
      <Table
        selectionType="single"
        trackBy="id"
        items={pagedItems}
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected([...detail.selectedItems])}
        loading={rulesQuery.isLoading}
        loadingText="Loading resolver rules"
        columnDefinitions={columns}
        ariaLabels={{
          selectionGroupLabel: "Resolver rule selection",
          itemSelectionLabel: (_data, item) => `Select ${item.name}`,
          tableLabel: "Resolver rules",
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
                    if (!outboundEndpointId && outboundOptions.length > 0) {
                      setOutboundEndpointId(outboundOptions[0].value ?? null);
                    }
                    setCreateOpen(true);
                  }}
                >
                  Create rule
                </Button>
              </SpaceBetween>
            }
          >
            Rules
          </Header>
        }
        filter={
          <TextFilter
            filteringText={filterText}
            filteringPlaceholder="Find resolver rules"
            filteringAriaLabel="Find resolver rules"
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
              <Box variant="strong">No resolver rules</Box>
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                Create rule
              </Button>
            </SpaceBetween>
          </Box>
        }
      />

      <Modal
        visible={createOpen}
        onDismiss={() => setCreateOpen(false)}
        header="Create resolver rule"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={createMutation.isPending}
                disabled={!name.trim() || !domainName.trim()}
                onClick={() => createMutation.mutate()}
              >
                Create rule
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
              placeholder="corp-onprem-forward"
            />
          </FormField>
          <FormField label="Domain name">
            <Input
              value={domainName}
              onChange={({ detail }) => setDomainName(detail.value)}
              placeholder="onprem.corp.local."
            />
          </FormField>
          <FormField label="Rule type">
            <Select
              selectedOption={
                RULE_TYPE_OPTIONS.find((o) => o.value === ruleType) ??
                RULE_TYPE_OPTIONS[0]
              }
              options={RULE_TYPE_OPTIONS}
              onChange={({ detail }) =>
                setRuleType(detail.selectedOption.value as "FORWARD" | "SYSTEM")
              }
            />
          </FormField>
          {ruleType === "FORWARD" && (
            <>
              <FormField label="Outbound endpoint">
                <Select
                  selectedOption={
                    outboundOptions.find((o) => o.value === outboundEndpointId) ??
                    null
                  }
                  options={outboundOptions}
                  placeholder="Select outbound endpoint"
                  onChange={({ detail }) =>
                    setOutboundEndpointId(detail.selectedOption.value ?? null)
                  }
                />
              </FormField>
              <FormField
                label="Target IP addresses"
                description="One ip:port per line (default port 53)."
              >
                <Textarea
                  value={targetIpsText}
                  onChange={({ detail }) => setTargetIpsText(detail.value)}
                  rows={3}
                />
              </FormField>
            </>
          )}
        </SpaceBetween>
      </Modal>

      <Modal
        visible={deleteOpen && selected.length === 1}
        onDismiss={() => setDeleteOpen(false)}
        header="Delete resolver rule"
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
          Are you sure you want to delete resolver rule{" "}
          <strong>{selected[0]?.name}</strong> ({selected[0]?.id})?
        </Box>
      </Modal>
    </ContentLayout>
  );
}
