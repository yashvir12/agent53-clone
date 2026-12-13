"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ApiError } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import { deleteHostedZone, type HostedZoneSummary } from "@/lib/zones-api";

export interface DeleteZoneModalProps {
  zone: HostedZoneSummary | null;
  visible: boolean;
  onDismiss: () => void;
  onDeleted?: () => void;
}

export function DeleteZoneModal({
  zone,
  visible,
  onDismiss,
  onDeleted,
}: DeleteZoneModalProps) {
  const queryClient = useQueryClient();
  const [confirmText, setConfirmText] = useState("");

  const mutation = useMutation({
    mutationFn: () => {
      if (!zone) {
        throw new Error("No hosted zone selected.");
      }
      return deleteHostedZone(zone.id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully deleted hosted zone ${zone?.name ?? ""}`, // UNVERIFIED-UI
      });
      onDeleted?.();
      onDismiss();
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
      onDismiss();
    },
  });

  const canDelete = confirmText === "delete" && !mutation.isPending;

  return (
    <Modal
      visible={visible && zone !== null}
      onDismiss={onDismiss}
      header="Delete hosted zone"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button
              variant="link"
              onClick={onDismiss}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!canDelete}
              loading={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              Delete
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Alert type="warning">
          Deleting a hosted zone is irreversible.
        </Alert>

        <Box variant="p">
          Are you sure you want to delete hosted zone{" "}
          <strong>{zone?.name}</strong> ({zone?.id})?
        </Box>

        <FormField
          label="To confirm the deletion, type delete in the field." // UNVERIFIED-UI
        >
          <Input
            value={confirmText}
            onChange={({ detail }) => setConfirmText(detail.value)}
            placeholder="delete"
            ariaLabel="Confirmation input"
          />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}
