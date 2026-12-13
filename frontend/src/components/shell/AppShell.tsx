"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import AppLayout, {
  type AppLayoutProps,
} from "@cloudscape-design/components/app-layout";
import Box from "@cloudscape-design/components/box";
import BreadcrumbGroup, {
  type BreadcrumbGroupProps,
} from "@cloudscape-design/components/breadcrumb-group";
import Button from "@cloudscape-design/components/button";
import Flashbar from "@cloudscape-design/components/flashbar";
import FormField from "@cloudscape-design/components/form-field";
import Input, { type InputProps } from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SideNavigation, {
  type SideNavigationProps,
} from "@cloudscape-design/components/side-navigation";
import SpaceBetween from "@cloudscape-design/components/space-between";
import TopNavigation, {
  type TopNavigationProps,
} from "@cloudscape-design/components/top-navigation";
import { logout, type AuthUser } from "@/lib/api";
import { addFlash, useFlashes } from "@/lib/flash";
import { useShellPageConfig } from "@/lib/shell-context";
import { ShortcutsModal, useShortcuts } from "@/lib/shortcuts";
import {
  useThemeSettings,
  type DensityPreference,
  type ThemePreference,
} from "@/lib/theme";
import styles from "./shell.module.css";

// UNVERIFIED-UI: Simple inline SVG mark for AWS-style top bar identity
const AWS_LOGO_DATA_URI =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">' +
      '<rect width="32" height="32" rx="6" fill="#FF9900"/>' +
      '<path d="M8 17c4.5 3.5 11.5 3.5 16 0" stroke="#232F3E" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M21 15l4 1.5-2 3.5" stroke="#232F3E" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
      "</svg>",
  );

// UNVERIFIED-UI: Route 53 left navigation structure from IMPLEMENTATION_PLAN.md §5.2
const NAV_ITEMS: SideNavigationProps.Item[] = [
  { type: "link", text: "Dashboard", href: "/route53/v2/dashboard" },
  { type: "link", text: "Hosted zones", href: "/route53/v2/hostedzones" },
  { type: "link", text: "Health checks", href: "/route53/v2/health-checks" },
  { type: "link", text: "Profiles", href: "/route53/v2/profiles" },
  {
    type: "expandable-link-group",
    text: "IP-based routing",
    href: "/route53/v2/cidr-collections",
    items: [
      {
        type: "link",
        text: "CIDR collections",
        href: "/route53/v2/cidr-collections",
      },
    ],
  },
  {
    type: "expandable-link-group",
    text: "Traffic flow",
    href: "/route53/v2/traffic-policies",
    items: [
      {
        type: "link",
        text: "Traffic policies",
        href: "/route53/v2/traffic-policies",
      },
      {
        type: "link",
        text: "Policy records",
        href: "/route53/v2/policy-records",
      },
    ],
  },
  {
    type: "expandable-link-group",
    text: "Domains",
    href: "/route53/v2/domains/registered",
    items: [
      {
        type: "link",
        text: "Registered domains",
        href: "/route53/v2/domains/registered",
      },
      {
        type: "link",
        text: "Requests",
        href: "/route53/v2/domains/requests",
      },
    ],
  },
  {
    type: "expandable-link-group",
    text: "Resolver",
    href: "/route53/v2/resolver/vpcs",
    items: [
      { type: "link", text: "VPCs", href: "/route53/v2/resolver/vpcs" },
      {
        type: "link",
        text: "Inbound endpoints",
        href: "/route53/v2/resolver/inbound-endpoints",
      },
      {
        type: "link",
        text: "Outbound endpoints",
        href: "/route53/v2/resolver/outbound-endpoints",
      },
      { type: "link", text: "Rules", href: "/route53/v2/resolver/rules" },
      {
        type: "link",
        text: "Query logging",
        href: "/route53/v2/resolver/query-logging",
      },
    ],
  },
  {
    type: "expandable-link-group",
    text: "DNS Firewall",
    href: "/route53/v2/dns-firewall/rule-groups",
    items: [
      {
        type: "link",
        text: "Rule groups",
        href: "/route53/v2/dns-firewall/rule-groups",
      },
      {
        type: "link",
        text: "Domain lists",
        href: "/route53/v2/dns-firewall/domain-lists",
      },
    ],
  },
  {
    type: "expandable-link-group",
    text: "Application Recovery Controller",
    href: "/route53/v2/arc/getting-started",
    items: [
      {
        type: "link",
        text: "Getting started",
        href: "/route53/v2/arc/getting-started",
      },
    ],
  },
];

const ROUTE_BREADCRUMBS: Record<string, BreadcrumbGroupProps.Item[]> = {
  "/route53/v2/dashboard": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Dashboard", href: "/route53/v2/dashboard" },
  ],
  "/route53/v2/hostedzones": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Hosted zones", href: "/route53/v2/hostedzones" },
  ],
  "/route53/v2/hostedzones/create": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Hosted zones", href: "/route53/v2/hostedzones" },
    { text: "Create hosted zone", href: "/route53/v2/hostedzones/create" },
  ],
  "/route53/v2/health-checks": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Health checks", href: "/route53/v2/health-checks" },
  ],
  "/route53/v2/profiles": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Profiles", href: "/route53/v2/profiles" },
  ],
  "/route53/v2/cidr-collections": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "IP-based routing", href: "/route53/v2/cidr-collections" },
    { text: "CIDR collections", href: "/route53/v2/cidr-collections" },
  ],
  "/route53/v2/traffic-policies": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Traffic flow", href: "/route53/v2/traffic-policies" },
    { text: "Traffic policies", href: "/route53/v2/traffic-policies" },
  ],
  "/route53/v2/policy-records": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Traffic flow", href: "/route53/v2/traffic-policies" },
    { text: "Policy records", href: "/route53/v2/policy-records" },
  ],
  "/route53/v2/domains/registered": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Domains", href: "/route53/v2/domains/registered" },
    { text: "Registered domains", href: "/route53/v2/domains/registered" },
  ],
  "/route53/v2/domains/requests": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Domains", href: "/route53/v2/domains/registered" },
    { text: "Requests", href: "/route53/v2/domains/requests" },
  ],
  "/route53/v2/resolver/vpcs": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Resolver", href: "/route53/v2/resolver/vpcs" },
    { text: "VPCs", href: "/route53/v2/resolver/vpcs" },
  ],
  "/route53/v2/resolver/inbound-endpoints": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Resolver", href: "/route53/v2/resolver/vpcs" },
    {
      text: "Inbound endpoints",
      href: "/route53/v2/resolver/inbound-endpoints",
    },
  ],
  "/route53/v2/resolver/outbound-endpoints": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Resolver", href: "/route53/v2/resolver/vpcs" },
    {
      text: "Outbound endpoints",
      href: "/route53/v2/resolver/outbound-endpoints",
    },
  ],
  "/route53/v2/resolver/rules": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Resolver", href: "/route53/v2/resolver/vpcs" },
    { text: "Rules", href: "/route53/v2/resolver/rules" },
  ],
  "/route53/v2/resolver/query-logging": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "Resolver", href: "/route53/v2/resolver/vpcs" },
    { text: "Query logging", href: "/route53/v2/resolver/query-logging" },
  ],
  "/route53/v2/dns-firewall/rule-groups": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "DNS Firewall", href: "/route53/v2/dns-firewall/rule-groups" },
    { text: "Rule groups", href: "/route53/v2/dns-firewall/rule-groups" },
  ],
  "/route53/v2/dns-firewall/domain-lists": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    { text: "DNS Firewall", href: "/route53/v2/dns-firewall/rule-groups" },
    { text: "Domain lists", href: "/route53/v2/dns-firewall/domain-lists" },
  ],
  "/route53/v2/arc/getting-started": [
    { text: "Route 53", href: "/route53/v2/hostedzones" },
    {
      text: "Application Recovery Controller",
      href: "/route53/v2/arc/getting-started",
    },
    { text: "Getting started", href: "/route53/v2/arc/getting-started" },
  ],
};

export interface AppShellProps {
  user?: AuthUser;
  breadcrumbs?: BreadcrumbGroupProps.Item[];
  contentType?: AppLayoutProps.ContentType;
  tools?: ReactNode;
  toolsHide?: boolean;
  toolsOpen?: boolean;
  onToolsChange?: AppLayoutProps["onToolsChange"];
  children: ReactNode;
}

export function AppShell({
  user,
  breadcrumbs,
  contentType = "default",
  tools,
  toolsHide,
  toolsOpen,
  onToolsChange,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const flashes = useFlashes();
  const shellConfig = useShellPageConfig();
  const { theme, resolvedMode, density, setTheme, setDensity } =
    useThemeSettings();

  const [navigationOpen, setNavigationOpen] = useState(true);
  const [searchValue, setSearchValue] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const searchInputRef = useRef<InputProps.Ref>(null);

  useShortcuts({
    onFocusFilter: shellConfig.onFocusFilter,
    onCreate: shellConfig.onCreate,
    onOpenHelp: () => setShortcutsOpen(true),
  });

  // Alt+S focuses the global search input in the top bar
  useEffect(() => {
    const handleAltS = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleAltS);
    return () => window.removeEventListener("keydown", handleAltS);
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await logout();
    } catch {
      // Proceed to /login even if session was already invalidated
    } finally {
      queryClient.clear();
      router.replace("/login");
    }
  }, [queryClient, router]);

  const activeNavHref = useMemo(() => {
    if (pathname.startsWith("/route53/v2/hostedzones")) {
      return "/route53/v2/hostedzones";
    }
    return pathname;
  }, [pathname]);

  const resolvedBreadcrumbs = useMemo<BreadcrumbGroupProps.Item[]>(() => {
    if (shellConfig.breadcrumbs && shellConfig.breadcrumbs.length > 0) {
      return shellConfig.breadcrumbs;
    }
    if (breadcrumbs && breadcrumbs.length > 0) {
      return breadcrumbs;
    }
    return (
      ROUTE_BREADCRUMBS[pathname] ?? [
        { text: "Route 53", href: "/route53/v2/hostedzones" },
        { text: "Hosted zones", href: "/route53/v2/hostedzones" },
      ]
    );
  }, [breadcrumbs, pathname, shellConfig.breadcrumbs]);

  const accountLabel = user
    ? `${user.username} @ ${user.account_alias || user.account_id}`
    : "Account";

  const utilities = useMemo<TopNavigationProps.Utility[]>(() => {
    return [
      {
        type: "menu-dropdown",
        text: "Services", // UNVERIFIED-UI
        iconName: "view-vertical",
        ariaLabel: "Services",
        items: [
          {
            id: "route53",
            text: "Route 53 (Current)",
            href: "/route53/v2/hostedzones",
          },
          { id: "vpc", text: "VPC (Mock)", disabled: true },
          { id: "ec2", text: "EC2 (Mock)", disabled: true },
          { id: "s3", text: "S3 (Mock)", disabled: true },
        ],
        onItemFollow: (event) => {
          if (event.detail.href) {
            event.preventDefault();
            router.push(event.detail.href);
          }
        },
      },
      {
        type: "button",
        iconName: "script",
        ariaLabel: "CloudShell",
        title: "CloudShell",
        onClick: () =>
          addFlash({
            type: "info",
            content: "CloudShell is not available in this demo environment.", // UNVERIFIED-UI
          }),
      },
      {
        type: "button",
        iconName: "notification",
        ariaLabel: "Notifications",
        title: "Notifications",
        onClick: () =>
          addFlash({
            type: "info",
            content: "No new notifications.", // UNVERIFIED-UI
          }),
      },
      {
        type: "button",
        iconSvg:
          resolvedMode === "dark" ? (
            <svg
              viewBox="0 0 16 16"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M13.5 9.8A5.5 5.5 0 0 1 6.2 2.5a5.5 5.5 0 1 0 7.3 7.3Z" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 16 16"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="8" cy="8" r="3" />
              <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.05 1.05M11.55 11.55l1.05 1.05M12.6 3.4l-1.05 1.05M4.45 11.55 3.4 12.6" />
            </svg>
          ),
        ariaLabel:
          resolvedMode === "dark"
            ? "Switch to light mode"
            : "Switch to dark mode",
        title:
          resolvedMode === "dark"
            ? "Switch to light mode"
            : "Switch to dark mode",
        onClick: () => setTheme(resolvedMode === "dark" ? "light" : "dark"),
      },
      {
        type: "button",
        iconName: "status-info",
        ariaLabel: "Help and keyboard shortcuts",
        title: "Keyboard shortcuts (?)",
        onClick: () => setShortcutsOpen(true),
      },
      {
        type: "menu-dropdown",
        text: "Global", // UNVERIFIED-UI
        title: "Region",
        items: [{ id: "global", text: "Global (us-east-1)" }],
      },
      {
        type: "menu-dropdown",
        text: accountLabel,
        description: user ? `Account ID: ${user.account_id}` : undefined,
        iconName: "user-profile",
        items: [
          { id: "account", text: "Account", disabled: true },
          { id: "settings", text: "Settings" },
          { id: "signout", text: "Sign out" },
        ],
        onItemClick: (event) => {
          if (event.detail.id === "settings") {
            setSettingsOpen(true);
          } else if (event.detail.id === "signout") {
            void handleSignOut();
          }
        },
      },
    ];
  }, [accountLabel, handleSignOut, resolvedMode, router, setTheme, user]);

  return (
    <>
      <div id="h" className={styles.header}>
        <TopNavigation
          identity={{
            href: "/route53/v2/hostedzones",
            title: "Route 53",
            logo: {
              src: AWS_LOGO_DATA_URI,
              alt: "AWS",
            },
            onFollow: (event) => {
              event.preventDefault();
              router.push("/route53/v2/hostedzones");
            },
          }}
          search={
            <Input
              ref={searchInputRef}
              type="search"
              value={searchValue}
              onChange={({ detail }) => setSearchValue(detail.value)}
              placeholder="Search [Alt+S]" // UNVERIFIED-UI
              ariaLabel="Global search"
            />
          }
          utilities={utilities}
          i18nStrings={{
            searchIconAriaLabel: "Search",
            searchDismissIconAriaLabel: "Close search",
            overflowMenuTriggerText: "More",
            overflowMenuTitleText: "All",
            overflowMenuBackIconAriaLabel: "Back",
            overflowMenuDismissIconAriaLabel: "Close menu",
          }}
        />
      </div>

      <AppLayout
        headerSelector="#h"
        footerSelector="#f"
        contentType={shellConfig.contentType ?? contentType}
        navigationOpen={navigationOpen}
        onNavigationChange={({ detail }) => setNavigationOpen(detail.open)}
        navigation={
          <SideNavigation
            header={{
              text: "Route 53",
              href: "/route53/v2/hostedzones",
            }}
            activeHref={activeNavHref}
            items={NAV_ITEMS}
            onFollow={(event) => {
              if (!event.detail.external && event.detail.href) {
                event.preventDefault();
                router.push(event.detail.href);
              }
            }}
          />
        }
        breadcrumbs={
          <BreadcrumbGroup
            items={resolvedBreadcrumbs}
            ariaLabel="Breadcrumbs"
            onFollow={(event) => {
              if (event.detail.href) {
                event.preventDefault();
                router.push(event.detail.href);
              }
            }}
          />
        }
        notifications={<Flashbar items={flashes} stackItems />}
        tools={tools}
        toolsHide={toolsHide ?? !tools}
        toolsOpen={toolsOpen}
        onToolsChange={onToolsChange}
        content={children}
        ariaLabels={{
          navigation: "Side navigation",
          navigationClose: "Close navigation",
          navigationToggle: "Open navigation",
          notifications: "Notifications",
          tools: "Help panel",
          toolsClose: "Close help panel",
          toolsToggle: "Open help panel",
        }}
      />

      {/* UNVERIFIED-UI: AWS console footer bar */}
      <footer id="f" className={styles.footer}>
        <div className={styles.footerGroup}>
          <button
            type="button"
            className={styles.footerLink}
            onClick={() =>
              addFlash({
                type: "info",
                content: "CloudShell is not available in this demo environment.",
              })
            }
          >
            CloudShell
          </button>
          <span className={styles.footerSeparator} aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className={styles.footerLink}
            onClick={() => setSettingsOpen(true)}
          >
            Feedback
          </button>
          <span className={styles.footerSeparator} aria-hidden="true">
            ·
          </span>
          <span className={styles.footerText}>English</span>
        </div>

        <div className={styles.footerGroup}>
          <span>© 2026, Amazon Web Services, Inc. or its affiliates.</span>
          <span className={styles.footerSeparator} aria-hidden="true">
            ·
          </span>
          <span className={styles.footerText}>Privacy</span>
          <span className={styles.footerSeparator} aria-hidden="true">
            ·
          </span>
          <span className={styles.footerText}>Terms</span>
          <span className={styles.footerSeparator} aria-hidden="true">
            ·
          </span>
          <span className={styles.footerText}>Cookie preferences</span>
        </div>
      </footer>

      <Modal
        visible={settingsOpen}
        onDismiss={() => setSettingsOpen(false)}
        header="Display settings"
        footer={
          <Box float="right">
            <Button variant="primary" onClick={() => setSettingsOpen(false)}>
              Done
            </Button>
          </Box>
        }
      >
        <SpaceBetween size="l">
          <FormField
            label="Visual mode"
            description="Choose how the console appears across page reloads."
          >
            <RadioGroup
              value={theme}
              onChange={({ detail }) =>
                setTheme(detail.value as ThemePreference)
              }
              items={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
                { value: "system", label: "System default" },
              ]}
            />
          </FormField>

          <FormField
            label="Content density"
            description="Adjust spacing in tables and forms."
          >
            <RadioGroup
              value={density}
              onChange={({ detail }) =>
                setDensity(detail.value as DensityPreference)
              }
              items={[
                { value: "comfortable", label: "Comfortable" },
                { value: "compact", label: "Compact" },
              ]}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <ShortcutsModal
        visible={shortcutsOpen}
        onDismiss={() => setShortcutsOpen(false)}
      />
    </>
  );
}
