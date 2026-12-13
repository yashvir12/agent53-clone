"use client";

import Modal from "@cloudscape-design/components/modal";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import SpaceBetween from "@cloudscape-design/components/space-between";

export interface ShortcutsModalProps {
  visible: boolean;
  onDismiss: () => void;
}

interface ShortcutRow {
  keys: string;
  description: string;
}

// UNVERIFIED-UI: Keyboard shortcut list for Route 53 console
const SHORTCUT_ROWS: ShortcutRow[] = [
  { keys: "/", description: "Focus table filter" },
  { keys: "c", description: "Create resource in current view" },
  { keys: "g then h", description: "Go to Hosted zones" },
  { keys: "?", description: "Open keyboard shortcuts" },
  { keys: "Alt + S", description: "Focus global search" },
];

export function ShortcutsModal({ visible, onDismiss }: ShortcutsModalProps) {
  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      header="Keyboard shortcuts"
      footer={
        <Box float="right">
          <Button variant="primary" onClick={onDismiss}>
            Close
          </Button>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="p" color="text-body-secondary">
          Shortcuts are disabled while typing in text fields.
        </Box>
        <ColumnLayout columns={2} variant="text-grid">
          {SHORTCUT_ROWS.map((row) => (
            <div key={row.keys}>
              <Box variant="awsui-key-label">{row.description}</Box>
              <Box variant="code">{row.keys}</Box>
            </div>
          ))}
        </ColumnLayout>
      </SpaceBetween>
    </Modal>
  );
}
