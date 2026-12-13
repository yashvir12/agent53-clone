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
import { RecordWizard } from "@/components/records/RecordWizard";
import { ApiError } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import {
  clearChangedFieldErrors,
  createEmptyRecordFormState,
  createRecordsBatch,
  fetchHostedZone,
  formatZoneNameDisplay,
  formStateToPayload,
  MAX_BATCH_RECORDS,
  mapRecordServerErrors,
  type RecordFieldErrors,
  type RecordFormState,
} from "@/lib/record-form";
import { useRegisterShellPage } from "@/lib/shell-context";

type CreateMode = "quick" | "wizard";

interface RecordCardEntry {
  id: string;
  state: RecordFormState;
}

let nextCardId = 1;

function makeRecordCard(): RecordCardEntry {
  return {
    id: `card-${nextCardId++}`,
    state: createEmptyRecordFormState(),
  };
}

export default function CreateRecordPage() {
  const params = useParams<{ zoneId: string }>();
  const zoneId = params.zoneId;
  const router = useRouter();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<CreateMode>("quick");
  const [cards, setCards] = useState<RecordCardEntry[]>(() => [
    makeRecordCard(),
  ]);
  const [cardErrors, setCardErrors] = useState<
    Record<number, RecordFieldErrors>
  >({});
  const [formError, setFormError] = useState<string | undefined>();

  const zoneQuery = useQuery({
    queryKey: ["hostedzone", zoneId],
    queryFn: () => fetchHostedZone(zoneId),
    enabled: Boolean(zoneId),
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
        text: "Create record",
        href: `${zoneDetailHref}/records/create`,
      },
    ],
  });

  const createMutation = useMutation({
    mutationFn: (drafts: RecordCardEntry[]) =>
      createRecordsBatch(
        zoneId,
        drafts.map((entry) => formStateToPayload(entry.state)),
      ),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzone", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["records", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully created ${created.length} ${created.length === 1 ? "record" : "records"} in ${displayZoneName}.`, // UNVERIFIED-UI
      });
      router.push(zoneDetailHref);
    },
    onError: (err) => {
      const mapped = mapRecordServerErrors(err);
      if (
        Object.keys(mapped.byIndex).length === 0 &&
        Object.keys(mapped.single).length > 0
      ) {
        setCardErrors({ 0: mapped.single });
      } else {
        setCardErrors(mapped.byIndex);
      }
      setFormError(mapped.formError);
    },
  });

  const updateCard = (index: number, next: RecordFormState) => {
    const prevState = cards[index]?.state;
    setCards((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, state: next } : item,
      ),
    );
    if (prevState) {
      setCardErrors((prev) => {
        const existing = prev[index];
        if (!existing) return prev;
        const cleared = clearChangedFieldErrors(prevState, next, existing);
        const copy = { ...prev };
        if (Object.keys(cleared).length === 0) {
          delete copy[index];
        } else {
          copy[index] = cleared;
        }
        return copy;
      });
    }
    setFormError(undefined);
  };

  const addCard = () => {
    if (cards.length >= MAX_BATCH_RECORDS) return;
    setCards((prev) => [...prev, makeRecordCard()]);
    setFormError(undefined);
  };

  const removeCard = (indexToRemove: number) => {
    if (cards.length <= 1) return;
    setCards((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setCardErrors((prev) => {
      const next: Record<number, RecordFieldErrors> = {};
      for (const [key, val] of Object.entries(prev)) {
        const idx = Number(key);
        if (idx < indexToRemove) {
          next[idx] = val;
        } else if (idx > indexToRemove) {
          next[idx - 1] = val;
        }
      }
      return next;
    });
    setFormError(undefined);
  };

  const handleQuickSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(undefined);
    setCardErrors({});
    createMutation.mutate(cards);
  };

  if (zoneQuery.isPending) {
    return (
      <ContentLayout header={<Header variant="h1">Create record</Header>}>
        <Box textAlign="center" padding="xxxl">
          <Spinner size="large" />
        </Box>
      </ContentLayout>
    );
  }

  if (zoneQuery.isError || !zoneQuery.data) {
    const errorMessage =
      zoneQuery.error instanceof ApiError
        ? zoneQuery.error.message
        : "Unable to load hosted zone.";
    return (
      <ContentLayout header={<Header variant="h1">Create record</Header>}>
        <Alert
          type="error"
          header="Failed to load hosted zone"
          action={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={() => void zoneQuery.refetch()}>Retry</Button>
              <Button onClick={() => router.push("/route53/v2/hostedzones")}>
                Hosted zones
              </Button>
            </SpaceBetween>
          }
        >
          {errorMessage}
        </Alert>
      </ContentLayout>
    );
  }

  if (mode === "wizard") {
    return (
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={`Configure a routing policy and create records in ${displayZoneName}.`}
            actions={
              <Button formAction="none" onClick={() => setMode("quick")}>
                Switch to quick create
              </Button>
            }
          >
            Create record
          </Header>
        }
      >
        <RecordWizard
          zoneId={zoneId}
          zoneName={zoneQuery.data.name}
          onSwitchToQuickCreate={() => setMode("quick")}
        />
      </ContentLayout>
    );
  }

  return (
    <ContentLayout
      header={
        <Header
          variant="h1" // UNVERIFIED-UI
          description={`Create one or more DNS records in ${displayZoneName}.`}
          actions={
            <Button
              formAction="none"
              onClick={() => setMode("wizard")}
              disabled={createMutation.isPending}
            >
              Switch to wizard
            </Button>
          }
        >
          Quick create record
        </Header>
      }
    >
      <form onSubmit={handleQuickSubmit}>
        <Form
          errorText={formError}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                formAction="none"
                onClick={() => router.push(zoneDetailHref)}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                formAction="submit"
                loading={createMutation.isPending}
              >
                Create records
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {cards.map((card, index) => (
              <Container
                key={card.id}
                header={
                  <Header
                    variant="h2"
                    actions={
                      cards.length > 1 ? (
                        <Button
                          formAction="none"
                          onClick={() => removeCard(index)}
                          disabled={createMutation.isPending}
                        >
                          Remove
                        </Button>
                      ) : undefined
                    }
                  >
                    {cards.length > 1 ? `Record ${index + 1}` : "Record details"}
                  </Header>
                }
              >
                <RecordForm
                  zoneName={zoneQuery.data.name}
                  value={card.state}
                  onChange={(next) => updateCard(index, next)}
                  errors={cardErrors[index]}
                  disabled={createMutation.isPending}
                  idPrefix={`quick-record-${card.id}`}
                />
              </Container>
            ))}

            <SpaceBetween direction="horizontal" size="s" alignItems="center">
              <Button
                formAction="none"
                iconName="add-plus"
                onClick={addCard}
                disabled={
                  cards.length >= MAX_BATCH_RECORDS || createMutation.isPending
                }
              >
                Add another record
              </Button>
              <Box variant="small" color="text-body-secondary">
                {cards.length} / {MAX_BATCH_RECORDS} records
              </Box>
            </SpaceBetween>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}
