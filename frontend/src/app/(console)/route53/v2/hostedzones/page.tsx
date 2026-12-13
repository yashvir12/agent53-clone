"use client";

import { Suspense, useState } from "react";
import Box from "@cloudscape-design/components/box";
import Spinner from "@cloudscape-design/components/spinner";
import { DeleteZoneModal } from "@/components/zones/DeleteZoneModal";
import { EditZoneModal } from "@/components/zones/EditZoneModal";
import { ZonesTable } from "@/components/zones/ZonesTable";
import type { HostedZoneSummary } from "@/lib/zones-api";

function HostedZonesContent() {
  const [editingZone, setEditingZone] = useState<HostedZoneSummary | null>(null);
  const [deletingZone, setDeletingZone] = useState<HostedZoneSummary | null>(
    null,
  );

  return (
    <>
      <ZonesTable
        onEditZone={(zone) => setEditingZone(zone)}
        onDeleteZone={(zone) => setDeletingZone(zone)}
      />

      <EditZoneModal
        key={
          editingZone
            ? `edit-${editingZone.id}-${editingZone.updated_at}`
            : "edit-closed"
        }
        zone={editingZone}
        visible={editingZone !== null}
        onDismiss={() => setEditingZone(null)}
      />

      <DeleteZoneModal
        key={deletingZone ? `delete-${deletingZone.id}` : "delete-closed"}
        zone={deletingZone}
        visible={deletingZone !== null}
        onDismiss={() => setDeletingZone(null)}
      />
    </>
  );
}

export default function HostedZonesPage() {
  return (
    <Suspense
      fallback={
        <Box textAlign="center" padding="xl">
          <Spinner size="large" />
        </Box>
      }
    >
      <HostedZonesContent />
    </Suspense>
  );
}
