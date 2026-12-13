"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ApiError, apiFetch } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import type { TagItem } from "@/types/route53";

const MAX_TAGS = 50;

interface EditableTagRow {
  rowId: string;
  key: string;
  value: string;
  keyError?: string;
  valueError?: string;
}

export interface ManageTagsModalProps {
  zoneId: string;
  initialTags: TagItem[];
  visible: boolean;
  onDismiss: () => void;
}

export function ManageTagsModal({
  zoneId,
  initialTags,
  visible,
  onDismiss,
}: ManageTagsModalProps) {
  const queryClient = useQueryClient();
  const [nextRowSeq, setNextRowSeq] = useState(initialTags.length + 1);
  const [rows, setRows] = useState<EditableTagRow[]>(() =>
    initialTags.map((tag, idx) => ({
      rowId: `tag-row-${idx}`,
      key: tag.key,
      value: tag.value,
    })),
  );
  const [submitError, setSubmitError] = useState<string | undefined>();

  const mutation = useMutation({
    mutationFn: (payload: TagItem[]) =>
      apiFetch<TagItem[]>(
        `/api/v1/hostedzones/${encodeURIComponent(zoneId)}/tags`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["hostedzone", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: "Successfully updated hosted zone tags.", // UNVERIFIED-UI
      });
      onDismiss();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const nextRows: EditableTagRow[] = rows.map((row) => ({
          ...row,
          keyError: undefined,
          valueError: undefined,
        }));
        let matchedField = false;
        if (err.fields) {
          for (const f of err.fields) {
            const match = /(?:body|tags)?\[(\d+)\]\.(key|value)/.exec(f.field);
            if (match) {
              const idx = Number.parseInt(match[1], 10);
              const target = match[2];
              if (nextRows[idx]) {
                matchedField = true;
                if (target === "key") {
                  nextRows[idx].keyError = f.message;
                } else {
                  nextRows[idx].valueError = f.message;
                }
              }
            }
          }
        }
        if (matchedField) {
          setRows(nextRows);
        }
        setSubmitError(err.message);
        addFlash({
          type: "error",
          header: "Failed to update hosted zone tags", // UNVERIFIED-UI
          content: err.message,
        });
      } else {
        const fallback = "Failed to update hosted zone tags.";
        setSubmitError(fallback);
        addFlash({
          type: "error",
          header: "Failed to update hosted zone tags", // UNVERIFIED-UI
          content: fallback,
        });
      }
    },
  });

  const handleAddTag = () => {
    if (rows.length >= MAX_TAGS) {
      return;
    }
    const seq = nextRowSeq;
    setNextRowSeq(seq + 1);
    setRows((prev) => [
      ...prev,
      { rowId: `tag-row-new-${seq}`, key: "", value: "" },
    ]);
  };

  const handleRemoveTag = (rowId: string) => {
    setRows((prev) => prev.filter((row) => row.rowId !== rowId));
    setSubmitError(undefined);
  };

  const handleUpdateField = (
    rowId: string,
    field: "key" | "value",
    val: string,
  ) => {
    setSubmitError(undefined);
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) {
          return row;
        }
        if (field === "key") {
          return { ...row, key: val, keyError: undefined };
        }
        return { ...row, value: val, valueError: undefined };
      }),
    );
  };

  const handleSave = () => {
    let hasError = false;
    const seenKeys = new Set<string>();
    const validatedRows = rows.map((row) => {
      const trimmedKey = row.key.trim();
      let keyError: string | undefined;
      let valueError: string | undefined;

      if (!trimmedKey) {
        keyError = "Key is required.";
        hasError = true;
      } else if (trimmedKey.length > 128) {
        keyError = "Key must be 128 characters or fewer.";
        hasError = true;
      } else if (seenKeys.has(trimmedKey)) {
        keyError = "Duplicate tag key.";
        hasError = true;
      } else {
        seenKeys.add(trimmedKey);
      }

      if (row.value.length > 256) {
        valueError = "Value must be 256 characters or fewer.";
        hasError = true;
      }

      return { ...row, keyError, valueError };
    });

    if (hasError) {
      setRows(validatedRows);
      return;
    }

    setSubmitError(undefined);
    mutation.mutate(
      validatedRows.map((row) => ({
        key: row.key.trim(),
        value: row.value,
      })),
    );
  };

  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      size="large"
      header="Manage tags" // UNVERIFIED-UI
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
              Save changes
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {submitError && (
          <Alert type="error" header="Unable to update tags">
            {submitError}
          </Alert>
        )}

        <Box variant="p" color="text-body-secondary">
          A tag is a label that you assign to an AWS resource. Each tag consists
          of a key and an optional value. You can add up to {MAX_TAGS} tags per
          hosted zone ({MAX_TAGS - rows.length} remaining).
        </Box>

        {rows.length === 0 ? (
          <Box variant="p" color="text-body-secondary">
            No tags defined. Choose <strong>Add tag</strong> to add a tag.
          </Box>
        ) : (
          <SpaceBetween size="s">
            {rows.map((row, idx) => (
              <Grid
                key={row.rowId}
                gridDefinition={[
                  { colspan: { default: 12, xs: 5 } },
                  { colspan: { default: 12, xs: 5 } },
                  { colspan: { default: 12, xs: 2 } },
                ]}
              >
                <FormField
                  label={idx === 0 ? "Key" : undefined}
                  errorText={row.keyError}
                >
                  <Input
                    value={row.key}
                    onChange={({ detail }) =>
                      handleUpdateField(row.rowId, "key", detail.value)
                    }
                    placeholder="Enter key"
                    ariaLabel={`Tag key ${idx + 1}`}
                  />
                </FormField>
                <FormField
                  label={idx === 0 ? "Value - optional" : undefined}
                  errorText={row.valueError}
                >
                  <Input
                    value={row.value}
                    onChange={({ detail }) =>
                      handleUpdateField(row.rowId, "value", detail.value)
                    }
                    placeholder="Enter value"
                    ariaLabel={`Tag value ${idx + 1}`}
                  />
                </FormField>
                <FormField label={idx === 0 ? "Action" : undefined}>
                  <Button
                    onClick={() => handleRemoveTag(row.rowId)}
                    disabled={mutation.isPending}
                    ariaLabel={`Remove tag ${idx + 1}`}
                  >
                    Remove
                  </Button>
                </FormField>
              </Grid>
            ))}
          </SpaceBetween>
        )}

        <div>
          <Button
            onClick={handleAddTag}
            disabled={rows.length >= MAX_TAGS || mutation.isPending}
          >
            Add tag
          </Button>
        </div>
      </SpaceBetween>
    </Modal>
  );
}
