"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { ApiError } from "@/lib/api";
import {
  getZoneDnssec,
  updateZoneDnssec,
  type ZoneDnssecUpdate,
} from "@/lib/extras-api";
import { addFlash } from "@/lib/flash";

export interface ZoneDnssecTabProps {
  zoneId: string;
  zoneName: string;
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

export function ZoneDnssecTab({ zoneId, zoneName }: ZoneDnssecTabProps) {
  const queryClient = useQueryClient();
  const [kskName, setKskName] = useState("");
  const [kskError, setKskError] = useState<string | undefined>();
  const [mutationError, setMutationError] = useState<string | undefined>();
  const [disableConfirmOpen, setDisableConfirmOpen] = useState(false);

  const defaultKskName = `${zoneName.replace(/\.$/, "")}-ksk`;

  const dnssecQuery = useQuery({
    queryKey: ["hostedzone", zoneId, "dnssec"],
    queryFn: () => getZoneDnssec(zoneId),
  });

  const dnssecMutation = useMutation({
    mutationFn: (payload: ZoneDnssecUpdate) => updateZoneDnssec(zoneId, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: ["hostedzone", zoneId, "dnssec"],
      });
      setMutationError(undefined);
      setKskError(undefined);
      setDisableConfirmOpen(false);
      if (updated.status === "SIGNING") {
        setKskName("");
        addFlash({
          type: "success",
          content: `DNSSEC signing enabled for ${zoneName} using KSK ${updated.ksk_name}.`, // UNVERIFIED-UI
        });
      } else {
        addFlash({
          type: "success",
          content: `DNSSEC signing disabled for ${zoneName}.`, // UNVERIFIED-UI
        });
      }
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to update DNSSEC signing configuration.";
      setMutationError(message);
      setDisableConfirmOpen(false);
      addFlash({
        type: "error",
        header: "Failed to update DNSSEC signing", // UNVERIFIED-UI
        content: message,
      });
    },
  });

  const handleEnable = () => {
    const trimmed = kskName.trim();
    if (trimmed.length > 128) {
      setKskError("KSK name must be 128 characters or fewer.");
      return;
    }
    setKskError(undefined);
    setMutationError(undefined);
    dnssecMutation.mutate({
      enabled: true,
      ksk_name: trimmed ? trimmed : null,
    });
  };

  if (dnssecQuery.isLoading) {
    return (
      <Container header={<Header variant="h2">DNSSEC signing</Header>}>
        <StatusIndicator type="loading">
          Loading DNSSEC signing status
        </StatusIndicator>
      </Container>
    );
  }

  if (dnssecQuery.isError || !dnssecQuery.data) {
    const message =
      dnssecQuery.error instanceof ApiError
        ? dnssecQuery.error.message
        : "Unable to load DNSSEC signing configuration.";
    return (
      <Container header={<Header variant="h2">DNSSEC signing</Header>}>
        <Alert
          type="error"
          header="Error loading DNSSEC signing configuration"
          action={
            <Button onClick={() => void dnssecQuery.refetch()}>Retry</Button>
          }
        >
          {message}
        </Alert>
      </Container>
    );
  }

  const dnssec = dnssecQuery.data;
  const isSigning = dnssec.status === "SIGNING";

  const pairs: KeyValuePairsProps.Pair[] = [
    {
      label: "Signing status", // UNVERIFIED-UI
      value: isSigning ? (
        <StatusIndicator type="success">SIGNING</StatusIndicator>
      ) : (
        <StatusIndicator type="stopped">NOT_SIGNING</StatusIndicator>
      ),
    },
    {
      label: "Key signing key (KSK) name", // UNVERIFIED-UI
      value: dnssec.ksk_name || "-",
    },
    {
      label: "KMS key ARN", // UNVERIFIED-UI
      value:
        isSigning && dnssec.kms_key_arn ? (
          <CopyToClipboard
            variant="inline"
            textToCopy={dnssec.kms_key_arn}
            copyButtonAriaLabel="Copy KMS key ARN"
            copySuccessText="Copied"
            copyErrorText="Failed to copy"
          />
        ) : (
          "-"
        ),
    },
    {
      label: "DS record", // UNVERIFIED-UI
      value:
        isSigning && dnssec.ds_record ? (
          <CopyToClipboard
            variant="inline"
            textToCopy={dnssec.ds_record}
            copyButtonAriaLabel="Copy DS record"
            copySuccessText="Copied"
            copyErrorText="Failed to copy"
          />
        ) : (
          "-"
        ),
    },
    {
      label: "Last updated", // UNVERIFIED-UI
      value: formatUtcTimestamp(dnssec.updated_at),
    },
  ];

  return (
    <>
      <Container
        header={
          <Header
            variant="h2"
            description="Manage Domain Name System Security Extensions (DNSSEC) signing and DS delegation records for this hosted zone." // UNVERIFIED-UI
            actions={
              isSigning ? (
                <Button
                  variant="primary"
                  disabled={dnssecMutation.isPending}
                  onClick={() => setDisableConfirmOpen(true)}
                >
                  Disable DNSSEC signing
                </Button>
              ) : (
                <Button
                  variant="primary"
                  loading={dnssecMutation.isPending}
                  onClick={handleEnable}
                >
                  Enable DNSSEC signing
                </Button>
              )
            }
          >
            DNSSEC signing
          </Header>
        }
      >
        <SpaceBetween size="l">
          {mutationError && (
            <Alert
              type="error"
              header="Unable to update DNSSEC signing"
              dismissible
              onDismiss={() => setMutationError(undefined)}
            >
              {mutationError}
            </Alert>
          )}

          <KeyValuePairs
            columns={2}
            items={pairs}
            ariaLabel="DNSSEC signing configuration"
          />

          {!isSigning && (
            <SpaceBetween size="m">
              <Alert type="info">
                DNSSEC signing is currently disabled for {zoneName}. Enter an
                optional key signing key (KSK) name below and choose{" "}
                <strong>Enable DNSSEC signing</strong> to generate a KSK and DS
                record.
              </Alert>
              <FormField
                label="Key signing key (KSK) name - optional" // UNVERIFIED-UI
                description={`Leave blank to auto-generate "${defaultKskName}".`}
                errorText={kskError}
              >
                <Input
                  value={kskName}
                  onChange={({ detail }) => {
                    setKskName(detail.value);
                    setKskError(undefined);
                  }}
                  placeholder={defaultKskName}
                  disabled={dnssecMutation.isPending}
                />
              </FormField>
            </SpaceBetween>
          )}
        </SpaceBetween>
      </Container>

      <Modal
        visible={disableConfirmOpen}
        onDismiss={() => setDisableConfirmOpen(false)}
        header="Disable DNSSEC signing" // UNVERIFIED-UI
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setDisableConfirmOpen(false)}
                disabled={dnssecMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={dnssecMutation.isPending}
                onClick={() => dnssecMutation.mutate({ enabled: false })}
              >
                Disable DNSSEC signing
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Alert type="warning">
            Disabling DNSSEC signing removes the key signing key (KSK) and DS
            record configuration for this hosted zone. Make sure any DS records
            have been removed from the parent domain registrar first to avoid
            DNS resolution failures.
          </Alert>
          <Box variant="p">
            Are you sure you want to disable DNSSEC signing for hosted zone{" "}
            <strong>{zoneName}</strong> ({zoneId})?
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}
