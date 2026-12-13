"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Box from "@cloudscape-design/components/box";
import Spinner from "@cloudscape-design/components/spinner";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { AppShell } from "@/components/shell/AppShell";
import { ApiError, getSession } from "@/lib/api";

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: getSession,
    retry: false,
  });

  useEffect(() => {
    if (sessionQuery.isError) {
      const err = sessionQuery.error;
      if (err instanceof ApiError && err.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      }
    }
  }, [pathname, router, sessionQuery.error, sessionQuery.isError]);

  if (sessionQuery.isPending) {
    return (
      <Box textAlign="center" padding="xxxl">
        <SpaceBetween size="s" direction="horizontal" alignItems="center">
          <Spinner size="large" />
          <Box variant="span" color="text-body-secondary">
            Loading Route 53 Console...
          </Box>
        </SpaceBetween>
      </Box>
    );
  }

  if (sessionQuery.isError || !sessionQuery.data) {
    return (
      <Box textAlign="center" padding="xxxl" color="text-body-secondary">
        Redirecting to sign in...
      </Box>
    );
  }

  return <AppShell user={sessionQuery.data.user}>{children}</AppShell>;
}
