"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tiles, { type TilesProps } from "@cloudscape-design/components/tiles";
import Wizard from "@cloudscape-design/components/wizard";
import { RecordForm } from "@/components/records/RecordForm";
import { addFlash } from "@/lib/flash";
import {
  clearChangedFieldErrors,
  createEmptyRecordFormState,
  createRecordsBatch,
  formatZoneNameDisplay,
  formStateToPayload,
  isAliasCapableType,
  MAX_BATCH_RECORDS,
  mapRecordServerErrors,
  ROUTING_POLICY_OPTIONS,
  validateDraftRecordClient,
  type RecordFieldErrors,
  type RecordFormState,
  type RoutingPolicy,
} from "@/lib/record-form";

export interface RecordWizardProps {
  zoneId: string;
  zoneName: string;
  onSwitchToQuickCreate?: () => void;
}

interface DraftRow {
  index: number;
  record: RecordFormState;
}

function getPolicyLabel(policy: RoutingPolicy): string {
  return (
    ROUTING_POLICY_OPTIONS.find((opt) => opt.value === policy)?.label ?? policy
  );
}

function splitDisplayValues(record: RecordFormState): string[] {
  if (record.is_alias && isAliasCapableType(record.type)) {
    return record.alias_target ? [record.alias_target] : ["-"];
  }
  const lines = record.valuesText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.length > 0 ? lines : ["-"];
}

function formatRecordDisplayName(name: string, displayZone: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return displayZone;
  }
  const lower = trimmed.toLowerCase().replace(/\.+$/, "");
  if (lower === displayZone.toLowerCase() || lower.endsWith(`.${displayZone.toLowerCase()}`)) {
    return lower;
  }
  return `${trimmed}.${displayZone}`;
}

function formatRowErrors(errors: RecordFieldErrors): string {
  return Object.values(errors).filter(Boolean).join(" ");
}

export function RecordWizard({
  zoneId,
  zoneName,
  onSwitchToQuickCreate,
}: RecordWizardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const displayZone = formatZoneNameDisplay(zoneName);
  const zoneDetailHref = `/route53/v2/hostedzones/${encodeURIComponent(zoneId)}`;

  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [routingPolicy, setRoutingPolicy] = useState<RoutingPolicy>("simple");
  const [draftRecords, setDraftRecords] = useState<RecordFormState[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDraftIndex, setEditingDraftIndex] = useState<number | null>(
    null,
  );
  const [modalDraft, setModalDraft] = useState<RecordFormState>(() =>
    createEmptyRecordFormState(),
  );
  const [modalErrors, setModalErrors] = useState<RecordFieldErrors>({});

  const [step2Error, setStep2Error] = useState<string | undefined>();
  const [step3Error, setStep3Error] = useState<string | undefined>();
  const [submitErrorsByIndex, setSubmitErrorsByIndex] = useState<
    Record<number, RecordFieldErrors>
  >({});

  const tileItems = useMemo<TilesProps.TilesDefinition[]>(
    () =>
      ROUTING_POLICY_OPTIONS.map((item) => ({
        value: item.value,
        label: item.label,
        description: item.description,
      })),
    [],
  );

  const draftRows = useMemo<DraftRow[]>(
    () => draftRecords.map((record, index) => ({ index, record })),
    [draftRecords],
  );

  const createMutation = useMutation({
    mutationFn: (records: RecordFormState[]) =>
      createRecordsBatch(zoneId, records.map(formStateToPayload)),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzone", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["records", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully created ${created.length} ${created.length === 1 ? "record" : "records"} in ${displayZone}.`, // UNVERIFIED-UI
      });
      router.push(zoneDetailHref);
    },
    onError: (err) => {
      const mapped = mapRecordServerErrors(err);
      setSubmitErrorsByIndex(mapped.byIndex);
      const indexedDetails = Object.entries(mapped.byIndex)
        .map(([idx, fieldErrs]) => `Record ${Number(idx) + 1}: ${formatRowErrors(fieldErrs)}`)
        .join(" ");
      setStep3Error(
        indexedDetails
          ? `${mapped.formError ?? "Failed to create records."} ${indexedDetails}`
          : (mapped.formError ?? "Failed to create records."),
      );
    },
  });

  const handlePolicyChange = (nextPolicy: RoutingPolicy) => {
    setRoutingPolicy(nextPolicy);
    setDraftRecords((prev) =>
      prev.map((rec) => ({
        ...rec,
        routing_policy: nextPolicy,
        set_identifier: nextPolicy === "simple" ? "" : rec.set_identifier,
      })),
    );
  };

  const openAddModal = () => {
    setEditingDraftIndex(null);
    setModalDraft(
      createEmptyRecordFormState({
        routing_policy: routingPolicy,
      }),
    );
    setModalErrors({});
    setModalOpen(true);
  };

  const openEditModal = (index: number) => {
    const existing = draftRecords[index];
    if (!existing) return;
    setEditingDraftIndex(index);
    setModalDraft(existing);
    setModalErrors(submitErrorsByIndex[index] ?? {});
    setModalOpen(true);
  };

  const handleModalSave = () => {
    const validationErrors = validateDraftRecordClient(modalDraft);
    if (Object.keys(validationErrors).length > 0) {
      setModalErrors(validationErrors);
      return;
    }

    if (editingDraftIndex !== null) {
      setDraftRecords((prev) =>
        prev.map((rec, idx) => (idx === editingDraftIndex ? modalDraft : rec)),
      );
    } else {
      setDraftRecords((prev) => [...prev, modalDraft]);
    }

    setStep2Error(undefined);
    setStep3Error(undefined);
    setSubmitErrorsByIndex({});
    setModalOpen(false);
  };

  const removeDraft = (indexToRemove: number) => {
    setDraftRecords((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setStep3Error(undefined);
    setSubmitErrorsByIndex({});
  };

  return (
    <>
      <Wizard
        activeStepIndex={activeStepIndex}
        onNavigate={({ detail }) => {
          if (detail.requestedStepIndex > 1 && draftRecords.length === 0) {
            setStep2Error("Define at least one record before continuing.");
            setActiveStepIndex(1);
            return;
          }
          setStep2Error(undefined);
          if (detail.requestedStepIndex < 2) {
            setStep3Error(undefined);
          }
          setActiveStepIndex(detail.requestedStepIndex);
        }}
        onCancel={() => router.push(zoneDetailHref)}
        onSubmit={() => {
          if (draftRecords.length === 0) {
            setStep3Error("Define at least one record before submitting.");
            return;
          }
          setStep3Error(undefined);
          createMutation.mutate(draftRecords);
        }}
        isLoadingNextStep={createMutation.isPending}
        submitButtonText="Create records" // UNVERIFIED-UI
        secondaryActions={
          onSwitchToQuickCreate ? (
            <Button
              formAction="none"
              onClick={onSwitchToQuickCreate}
              disabled={createMutation.isPending}
            >
              Switch to quick create
            </Button>
          ) : undefined
        }
        i18nStrings={{
          stepNumberLabel: (stepNumber) => `Step ${stepNumber}`,
          collapsedStepsLabel: (stepNumber, stepsCount) =>
            `Step ${stepNumber} of ${stepsCount}`,
          skipToButtonLabel: (step, stepNumber) =>
            `Skip to ${step.title || `Step ${stepNumber}`}`,
          navigationAriaLabel: "Create record wizard steps",
          errorIconAriaLabel: "Error",
          cancelButton: "Cancel",
          previousButton: "Previous",
          nextButton: "Next",
          optional: "optional",
        }}
        steps={[
          {
            title: "Choose routing policy", // UNVERIFIED-UI
            description:
              "Choose how Route 53 responds to DNS queries for the records you create.", // UNVERIFIED-UI
            content: (
              <Tiles
                columns={2}
                value={routingPolicy}
                onChange={({ detail }) =>
                  handlePolicyChange(detail.value as RoutingPolicy)
                }
                items={tileItems}
                ariaLabel="Routing policy"
              />
            ),
          },
          {
            title: "Configure records", // UNVERIFIED-UI
            description: `Define one or more ${getPolicyLabel(routingPolicy)} records for ${displayZone}.`, // UNVERIFIED-UI
            errorText: step2Error,
            content: (
              <Table
                items={draftRows}
                trackBy={(row) => String(row.index)}
                header={
                  <Header
                    variant="h2"
                    counter={`(${draftRows.length})`}
                    actions={
                      <Button
                        variant="primary"
                        formAction="none"
                        onClick={openAddModal}
                        disabled={draftRows.length >= MAX_BATCH_RECORDS}
                      >
                        Define record
                      </Button>
                    }
                  >
                    Records to create
                  </Header>
                }
                empty={
                  <Box textAlign="center" color="inherit" padding="l">
                    <SpaceBetween size="m">
                      <b>No records defined</b>
                      <Box variant="p" color="inherit">
                        Add at least one record to continue to review.
                      </Box>
                      <Button formAction="none" onClick={openAddModal}>
                        Define record
                      </Button>
                    </SpaceBetween>
                  </Box>
                }
                columnDefinitions={[
                  {
                    id: "name",
                    header: "Record name",
                    cell: (row) =>
                      formatRecordDisplayName(row.record.name, displayZone),
                  },
                  {
                    id: "type",
                    header: "Type",
                    cell: (row) => row.record.type,
                  },
                  {
                    id: "policy",
                    header: "Routing policy",
                    cell: (row) => getPolicyLabel(row.record.routing_policy),
                  },
                  {
                    id: "identifier",
                    header: "Differentiator",
                    cell: (row) => row.record.set_identifier || "-",
                  },
                  {
                    id: "value",
                    header: "Value / Route traffic to",
                    cell: (row) => (
                      <div>
                        {splitDisplayValues(row.record).map((val, idx) => (
                          <div key={`${row.index}-val-${idx}`}>{val}</div>
                        ))}
                      </div>
                    ),
                  },
                  {
                    id: "ttl",
                    header: "TTL (seconds)",
                    cell: (row) =>
                      row.record.is_alias &&
                      isAliasCapableType(row.record.type)
                        ? "-"
                        : row.record.ttl,
                  },
                  {
                    id: "actions",
                    header: "Actions",
                    cell: (row) => (
                      <SpaceBetween direction="horizontal" size="xs">
                        <Button
                          variant="inline-link"
                          formAction="none"
                          onClick={() => openEditModal(row.index)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="inline-link"
                          formAction="none"
                          onClick={() => removeDraft(row.index)}
                        >
                          Delete
                        </Button>
                      </SpaceBetween>
                    ),
                  },
                ]}
              />
            ),
          },
          {
            title: "Review and create", // UNVERIFIED-UI
            description:
              "Review the records below before creating them in the hosted zone.", // UNVERIFIED-UI
            errorText: step3Error,
            content: (
              <Table
                items={draftRows}
                trackBy={(row) => String(row.index)}
                header={
                  <Header variant="h2" counter={`(${draftRows.length})`}>
                    Records summary
                  </Header>
                }
                columnDefinitions={[
                  {
                    id: "name",
                    header: "Record name",
                    cell: (row) =>
                      formatRecordDisplayName(row.record.name, displayZone),
                  },
                  {
                    id: "type",
                    header: "Type",
                    cell: (row) => row.record.type,
                  },
                  {
                    id: "policy",
                    header: "Routing policy",
                    cell: (row) => getPolicyLabel(row.record.routing_policy),
                  },
                  {
                    id: "identifier",
                    header: "Differentiator",
                    cell: (row) => row.record.set_identifier || "-",
                  },
                  {
                    id: "alias",
                    header: "Alias",
                    cell: (row) =>
                      row.record.is_alias &&
                      isAliasCapableType(row.record.type)
                        ? "Yes"
                        : "No",
                  },
                  {
                    id: "value",
                    header: "Value / Route traffic to",
                    cell: (row) => (
                      <div>
                        {splitDisplayValues(row.record).map((val, idx) => (
                          <div key={`${row.index}-rev-${idx}`}>{val}</div>
                        ))}
                      </div>
                    ),
                  },
                  {
                    id: "ttl",
                    header: "TTL (seconds)",
                    cell: (row) =>
                      row.record.is_alias &&
                      isAliasCapableType(row.record.type)
                        ? "-"
                        : row.record.ttl,
                  },
                  {
                    id: "status",
                    header: "Status",
                    cell: (row) => {
                      const rowErrs = submitErrorsByIndex[row.index];
                      if (rowErrs && Object.keys(rowErrs).length > 0) {
                        return (
                          <StatusIndicator type="error">
                            {formatRowErrors(rowErrs)}
                          </StatusIndicator>
                        );
                      }
                      return (
                        <StatusIndicator type="success">
                          Ready
                        </StatusIndicator>
                      );
                    },
                  },
                ]}
              />
            ),
          },
        ]}
      />

      <Modal
        visible={modalOpen}
        onDismiss={() => setModalOpen(false)}
        size="large"
        header={editingDraftIndex !== null ? "Edit record" : "Define record"} // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                formAction="none"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                formAction="none"
                onClick={handleModalSave}
              >
                {editingDraftIndex !== null ? "Save" : "Define"}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <RecordForm
          zoneName={zoneName}
          value={modalDraft}
          onChange={(next) => {
            setModalErrors((prevErrs) =>
              clearChangedFieldErrors(modalDraft, next, prevErrs),
            );
            setModalDraft(next);
          }}
          errors={modalErrors}
          lockRoutingPolicy={true}
          idPrefix="wizard-modal"
        />
      </Modal>
    </>
  );
}
