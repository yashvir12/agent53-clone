"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import FileUpload from "@cloudscape-design/components/file-upload";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Textarea from "@cloudscape-design/components/textarea";
import { ApiError } from "@/lib/api";
import { addFlash } from "@/lib/flash";
import {
  formatZoneNameDisplay,
  importZoneFile,
  type BindImportErrorItem,
  type BindImportResult,
  type ImportMode,
} from "@/lib/record-form";

export interface ImportZoneModalProps {
  zoneId: string;
  zoneName: string;
  visible: boolean;
  onDismiss: () => void;
  onImported: () => void;
}

function parseLineErrorsFromApi(err: ApiError): BindImportErrorItem[] {
  const result: BindImportErrorItem[] = [];
  for (const item of err.fields ?? []) {
    const match = /^line:(\d+)$/.exec(item.field);
    if (match) {
      result.push({ line: Number(match[1]), message: item.message });
    }
  }
  return result;
}

export function ImportZoneModal({
  zoneId,
  zoneName,
  visible,
  onDismiss,
  onImported,
}: ImportZoneModalProps) {
  const queryClient = useQueryClient();
  const displayZone = formatZoneNameDisplay(zoneName);

  const [files, setFiles] = useState<File[]>([]);
  const [content, setContent] = useState("");
  const [mode, setMode] = useState<ImportMode>("skip");
  const [contentError, setContentError] = useState<string | undefined>();
  const [fileError, setFileError] = useState<string | undefined>();
  const [previewResult, setPreviewResult] = useState<BindImportResult | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | undefined>();
  const [submitLineErrors, setSubmitLineErrors] = useState<
    BindImportErrorItem[]
  >([]);

  const resetModalState = () => {
    setFiles([]);
    setContent("");
    setMode("skip");
    setContentError(undefined);
    setFileError(undefined);
    setPreviewResult(null);
    setSubmitError(undefined);
    setSubmitLineErrors([]);
  };

  const handleDismiss = () => {
    resetModalState();
    onDismiss();
  };

  const previewMutation = useMutation({
    mutationFn: () => importZoneFile(zoneId, content, mode, true),
    onSuccess: (result) => {
      setPreviewResult(result);
      setSubmitError(undefined);
      setSubmitLineErrors([]);
    },
    onError: (err) => {
      setPreviewResult(null);
      if (err instanceof ApiError) {
        setSubmitError(err.message);
        setSubmitLineErrors(parseLineErrorsFromApi(err));
      } else {
        setSubmitError("Failed to preview zone file.");
        setSubmitLineErrors([]);
      }
    },
  });

  const importMutation = useMutation({
    mutationFn: () => importZoneFile(zoneId, content, mode, false),
    onSuccess: (result) => {
      const importedCount = result.to_create + result.to_update;
      void queryClient.invalidateQueries({ queryKey: ["hostedzone", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["records", zoneId] });
      void queryClient.invalidateQueries({ queryKey: ["hostedzones"] });
      addFlash({
        type: "success",
        content: `Imported ${importedCount} records`, // UNVERIFIED-UI
      });
      resetModalState();
      onImported();
      onDismiss();
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
        setSubmitLineErrors(parseLineErrorsFromApi(err));
      } else {
        setSubmitError("Failed to import zone file.");
        setSubmitLineErrors([]);
      }
    },
  });

  const isBusy = previewMutation.isPending || importMutation.isPending;

  const validateContent = (): boolean => {
    if (!content.trim()) {
      setContentError("Zone file content is required.");
      return false;
    }
    setContentError(undefined);
    return true;
  };

  const handlePreview = () => {
    if (!validateContent()) return;
    setSubmitError(undefined);
    setSubmitLineErrors([]);
    previewMutation.mutate();
  };

  const handleImport = () => {
    if (!validateContent()) return;
    setSubmitError(undefined);
    setSubmitLineErrors([]);
    importMutation.mutate();
  };

  const handleFilesChange = async (nextFiles: File[]) => {
    setFiles(nextFiles);
    setFileError(undefined);
    if (nextFiles.length === 0) {
      return;
    }
    const file = nextFiles[0];
    try {
      const text = await file.text();
      setContent(text);
      setContentError(undefined);
      setPreviewResult(null);
      setSubmitError(undefined);
      setSubmitLineErrors([]);
    } catch {
      setFileError(`Unable to read "${file.name}".`);
    }
  };

  const activeErrors =
    submitLineErrors.length > 0
      ? submitLineErrors
      : (previewResult?.errors ?? []);

  return (
    <Modal
      visible={visible}
      onDismiss={handleDismiss}
      size="large"
      header="Import zone file" // UNVERIFIED-UI
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button
              variant="link"
              formAction="none"
              onClick={handleDismiss}
              disabled={isBusy}
            >
              Cancel
            </Button>
            <Button
              formAction="none"
              onClick={handlePreview}
              loading={previewMutation.isPending}
              disabled={importMutation.isPending}
            >
              Preview
            </Button>
            <Button
              variant="primary"
              formAction="none"
              onClick={handleImport}
              loading={importMutation.isPending}
              disabled={previewMutation.isPending}
            >
              Import
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="p" color="text-body-secondary">
          Upload or paste a BIND-formatted zone file to import records into{" "}
          <strong>{displayZone}</strong>.
        </Box>

        {submitError && (
          <Alert type="error" header="Zone file import failed">
            {submitError}
          </Alert>
        )}

        <FormField
          label="Upload zone file - optional" // UNVERIFIED-UI
          constraintText="Accepted formats: .txt, .zone, .bind"
          errorText={fileError}
        >
          <FileUpload
            accept=".txt,.zone,.bind"
            value={files}
            onChange={({ detail }) => {
              void handleFilesChange(detail.value);
            }}
            showFileSize
            i18nStrings={{
              uploadButtonText: (multiple) =>
                multiple ? "Choose files" : "Choose file",
              dropzoneText: (multiple) =>
                multiple
                  ? "Drop files to upload"
                  : "Drop zone file to upload",
              removeFileAriaLabel: (_fileIndex, fileName) =>
                `Remove ${fileName}`,
              limitShowFewer: "Show fewer files",
              limitShowMore: "Show more files",
              errorIconAriaLabel: "Error",
              warningIconAriaLabel: "Warning",
            }}
          />
        </FormField>

        <FormField
          label="Zone file content" // UNVERIFIED-UI
          constraintText="Paste BIND zone directives ($ORIGIN, $TTL) and resource records."
          errorText={contentError}
          controlId="import-zone-content"
        >
          <Textarea
            controlId="import-zone-content"
            value={content}
            onChange={({ detail }) => {
              setContent(detail.value);
              setContentError(undefined);
              setPreviewResult(null);
              setSubmitError(undefined);
              setSubmitLineErrors([]);
            }}
            rows={8}
            placeholder={`$ORIGIN ${displayZone}.\n$TTL 300\nwww IN A 192.0.2.1`}
            disabled={isBusy}
            ariaLabel="Zone file content"
          />
        </FormField>

        <FormField label="Existing record handling">
          <RadioGroup
            value={mode}
            onChange={({ detail }) => {
              setMode(detail.value as ImportMode);
              setPreviewResult(null);
              setSubmitError(undefined);
              setSubmitLineErrors([]);
            }}
            items={[
              {
                value: "skip",
                label: "Skip existing",
                description:
                  "Keep existing records if a record with the same name and type already exists.",
              },
              {
                value: "overwrite",
                label: "Overwrite existing",
                description:
                  "Replace TTL and values of existing simple records matching by name and type.",
              },
            ]}
          />
        </FormField>

        {previewResult && (
          <SpaceBetween size="s">
            <Alert
              type={previewResult.errors.length > 0 ? "warning" : "info"}
              header="Dry-run preview"
            >
              <ColumnLayout columns={3} variant="text-grid">
                <div>
                  <Box variant="awsui-key-label">To create</Box>
                  <StatusIndicator type="success">
                    {previewResult.to_create}
                  </StatusIndicator>
                </div>
                <div>
                  <Box variant="awsui-key-label">To update</Box>
                  <StatusIndicator type="info">
                    {previewResult.to_update}
                  </StatusIndicator>
                </div>
                <div>
                  <Box variant="awsui-key-label">Skipped</Box>
                  <StatusIndicator type="stopped">
                    {previewResult.skipped.length}
                  </StatusIndicator>
                </div>
              </ColumnLayout>
            </Alert>

            {previewResult.skipped.length > 0 && (
              <ExpandableSection
                headerText={`Skipped records (${previewResult.skipped.length})`}
              >
                <Table
                  variant="embedded"
                  items={previewResult.skipped}
                  columnDefinitions={[
                    {
                      id: "name",
                      header: "Name",
                      cell: (item) => item.name,
                    },
                    {
                      id: "type",
                      header: "Type",
                      cell: (item) => item.type,
                    },
                    {
                      id: "reason",
                      header: "Reason",
                      cell: (item) => item.reason,
                    },
                  ]}
                />
              </ExpandableSection>
            )}
          </SpaceBetween>
        )}

        {activeErrors.length > 0 && (
          <Table
            variant="embedded"
            header={
              <Header variant="h3" counter={`(${activeErrors.length})`}>
                Zone file errors
              </Header>
            }
            items={activeErrors}
            columnDefinitions={[
              {
                id: "line",
                header: "Line",
                width: 90,
                cell: (item) => item.line,
              },
              {
                id: "message",
                header: "Message",
                cell: (item) => item.message,
              },
            ]}
          />
        )}
      </SpaceBetween>
    </Modal>
  );
}
