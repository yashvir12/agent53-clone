"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ApiError } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import { batchDeleteRecords, type RecordSetItem } from "@/lib/records-api";

export interface DeleteRecordsModalProps {
  zoneId: string;
  records: RecordSetItem[];
  visible: boolean;
  onDismiss: () => void;
  onDeleted?: () => void;
}

export function DeleteRecordsModal({
  zoneId,
  records,
  visible,
  onDismiss,
  onDeleted,
}: DeleteRecordsModalProps) {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () =>
      batchDeleteRecords(
        zoneId,
        records.map((r) => r.id),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["records", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["hostedzone", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Successfully deleted ${records.length} ${records.length === 1 ? "record" : "records"}.`, // UNVERIFIED-UI
      });
      onDeleted?.();
      onDismiss();
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to delete selected record(s).";
      addFlash({
        type: "error",
        header: "Failed to delete record(s)", // UNVERIFIED-UI
        content: message,
      });
      onDismiss();
    },
  });

  const canDelete = records.length > 0 && !mutation.isPending;

  return (
    <Modal
      visible={visible && records.length > 0}
      onDismiss={onDismiss}
      header="Delete record(s)" // UNVERIFIED-UI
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
          Deleting DNS records cannot be undone and may disrupt traffic to your
          domain.
        </Alert>

        <Box variant="p">
          Are you sure you want to delete the following{" "}
          <strong>{records.length}</strong>{" "}
          {records.length === 1 ? "record" : "records"}?
        </Box>

        <Box variant="div">
          <ul>
            {records.map((record) => (
              <li key={record.id}>
                <strong>{record.fqdn}</strong> ({record.type}
                {record.set_identifier ? `, ${record.set_identifier}` : ""})
              </li>
            ))}
          </ul>
        </Box>
      </SpaceBetween>
    </Modal>
  );
}
