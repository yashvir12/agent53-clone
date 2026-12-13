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
import { patchHostedZone, type HostedZoneSummary } from "@/lib/zones-api";

export interface EditZoneModalProps {
  zone: HostedZoneSummary | null;
  visible: boolean;
  onDismiss: () => void;
}

export function EditZoneModal({
  zone,
  visible,
  onDismiss,
}: EditZoneModalProps) {
  const queryClient = useQueryClient();
  const [comment, setComment] = useState(() => zone?.comment ?? "");
  const [commentError, setCommentError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | undefined>();

  const mutation = useMutation({
    mutationFn: (nextComment: string) => {
      if (!zone) {
        throw new Error("No hosted zone selected.");
      }
      return patchHostedZone(zone.id, { comment: nextComment });
    },
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully updated hosted zone ${updated.name}`, // UNVERIFIED-UI
      });
      onDismiss();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const commentField = err.fields?.find((f) => f.field === "comment");
        if (commentField) {
          setCommentError(commentField.message);
        } else {
          setSubmitError(err.message);
        }
      } else {
        setSubmitError("Failed to update hosted zone.");
      }
    },
  });

  const handleSave = () => {
    if (comment.length > 256) {
      setCommentError("Description must be 256 characters or fewer.");
      return;
    }
    setSubmitError(undefined);
    mutation.mutate(comment);
  };

  return (
    <Modal
      visible={visible && zone !== null}
      onDismiss={onDismiss}
      header="Edit hosted zone" // UNVERIFIED-UI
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
              onClick={handleSave}
              loading={mutation.isPending}
            >
              Save
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {submitError && (
          <Alert type="error" header="Unable to update hosted zone">
            {submitError}
          </Alert>
        )}

        <FormField label="Hosted zone name">
          <Box variant="p">{zone?.name ?? "-"}</Box>
        </FormField>

        <FormField
          label="Description - optional"
          constraintText="Maximum 256 characters."
          errorText={commentError}
        >
          <Input
            value={comment}
            onChange={({ detail }) => {
              setComment(detail.value);
              setCommentError(undefined);
            }}
            placeholder="Enter a description" // UNVERIFIED-UI
            ariaLabel="Description"
          />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}
