"use client";

import { useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Form from "@cloudscape-design/components/form";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Spinner from "@cloudscape-design/components/spinner";
import { RecordForm } from "@/components/records/RecordForm";
import { ApiError } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import {
  clearChangedFieldErrors,
  fetchHostedZone,
  fetchRecord,
  formatZoneNameDisplay,
  formStateToPayload,
  mapRecordServerErrors,
  recordItemToFormState,
  updateRecord,
  type HostedZoneBasic,
  type RecordFieldErrors,
  type RecordFormState,
  type RecordSetItem,
} from "@/lib/record-form";
import { useRegisterShellPage } from "@/lib/shell-context";

interface EditRecordFormPanelProps {
  zone: HostedZoneBasic;
  record: RecordSetItem;
}

function EditRecordFormPanel({ zone, record }: EditRecordFormPanelProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [formState, setFormState] = useState<RecordFormState>(() =>
    recordItemToFormState(record),
  );
  const [fieldErrors, setFieldErrors] = useState<RecordFieldErrors>({});
  const [formError, setFormError] = useState<string | undefined>();

  const zoneDetailHref = `/route53/v2/hostedzones/${encodeURIComponent(zone.id)}`;
  const displayZoneName = formatZoneNameDisplay(zone.name);

  const updateMutation = useMutation({
    mutationFn: (state: RecordFormState) =>
      updateRecord(zone.id, record.id, formStateToPayload(state)),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzone", zone.id] });
      void queryClient.invalidateQueries({ queryKey: ["records", zone.id] });
      void queryClient.invalidateQueries({
        queryKey: ["record", zone.id, record.id],
      });
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully updated record ${updated.fqdn} (${updated.type}).`, // UNVERIFIED-UI
      });
      router.push(zoneDetailHref);
    },
    onError: (err) => {
      const mapped = mapRecordServerErrors(err);
      const nextFieldErrors =
        Object.keys(mapped.single).length > 0
          ? mapped.single
          : (mapped.byIndex[0] ?? {});
      setFieldErrors(nextFieldErrors);
      setFormError(mapped.formError);
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(undefined);
    setFieldErrors({});
    updateMutation.mutate(formState);
  };

  return (
    <ContentLayout
      header={
        <Header
          variant="h1" // UNVERIFIED-UI
          description={`Edit ${record.fqdn} (${record.type}) in ${displayZoneName}.`}
        >
          Edit record
        </Header>
      }
    >
      <form onSubmit={handleSubmit}>
        <Form
          errorText={formError}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                formAction="none"
                onClick={() => router.push(zoneDetailHref)}
                disabled={updateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                formAction="submit"
                loading={updateMutation.isPending}
              >
                Save changes
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="m">
            {record.is_system && (
              <Alert type="info" header="System record">
                This is a required system {record.type} record. You can update
                its TTL or values, but its name and type are read-only and it
                cannot be deleted.
              </Alert>
            )}

            <Container header={<Header variant="h2">Record details</Header>}>
              <RecordForm
                zoneName={zone.name}
                value={formState}
                onChange={(next) => {
                  setFieldErrors((prev) =>
                    clearChangedFieldErrors(formState, next, prev),
                  );
                  setFormState(next);
                  setFormError(undefined);
                }}
                errors={fieldErrors}
                isEdit={true}
                disabled={updateMutation.isPending}
                idPrefix="edit-record"
              />
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

export default function EditRecordPage() {
  const params = useParams<{ zoneId: string; recordId: string }>();
  const zoneId = params.zoneId;
  const recordId = params.recordId;
  const router = useRouter();

  const zoneQuery = useQuery({
    queryKey: ["hostedzone", zoneId],
    queryFn: () => fetchHostedZone(zoneId),
    enabled: Boolean(zoneId),
  });

  const recordQuery = useQuery({
    queryKey: ["record", zoneId, recordId],
    queryFn: () => fetchRecord(zoneId, recordId),
    enabled: Boolean(zoneId) && Boolean(recordId),
  });

  const zoneDetailHref = `/route53/v2/hostedzones/${encodeURIComponent(zoneId)}`;
  const displayZoneName = zoneQuery.data
    ? formatZoneNameDisplay(zoneQuery.data.name)
    : zoneId;

  useRegisterShellPage({
    breadcrumbs: [
      { text: "Route 53", href: "/route53/v2/hostedzones" },
      { text: "Hosted zones", href: "/route53/v2/hostedzones" },
      { text: displayZoneName, href: zoneDetailHref },
      {
        text: "Edit record",
        href: `${zoneDetailHref}/records/${encodeURIComponent(recordId)}/edit`,
      },
    ],
  });

  if (zoneQuery.isPending || recordQuery.isPending) {
    return (
      <ContentLayout header={<Header variant="h1">Edit record</Header>}>
        <Box textAlign="center" padding="xxxl">
          <Spinner size="large" />
        </Box>
      </ContentLayout>
    );
  }

  if (
    zoneQuery.isError ||
    recordQuery.isError ||
    !zoneQuery.data ||
    !recordQuery.data
  ) {
    const err = zoneQuery.error ?? recordQuery.error;
    const errorMessage =
      err instanceof ApiError
        ? err.message
        : "Unable to load record details.";
    return (
      <ContentLayout header={<Header variant="h1">Edit record</Header>}>
        <Alert
          type="error"
          header="Failed to load record"
          action={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                onClick={() => {
                  void zoneQuery.refetch();
                  void recordQuery.refetch();
                }}
              >
                Retry
              </Button>
              <Button onClick={() => router.push(zoneDetailHref)}>
                Back to hosted zone
              </Button>
            </SpaceBetween>
          }
        >
          {errorMessage}
        </Alert>
      </ContentLayout>
    );
  }

  return (
    <EditRecordFormPanel
      key={`${recordQuery.data.id}-${recordQuery.data.updated_at}`}
      zone={zoneQuery.data}
      record={recordQuery.data}
    />
  );
}
