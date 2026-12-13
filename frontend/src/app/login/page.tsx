"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ApiError, getSession, login, registerAccount } from "@/lib/api";
import { useThemeSettings } from "@/lib/theme";
import styles from "./login.module.css";

const DEFAULT_REDIRECT = "/route53/v2/hostedzones";
const SHOW_DEMO_HINT = process.env.NEXT_PUBLIC_SHOW_DEMO_HINT !== "false";

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return DEFAULT_REDIRECT;
  }
  return rawNext;
}

function AwsWordmark({ isDark }: { isDark: boolean }) {
  const textFill = isDark ? "#FFFFFF" : "#232F3E";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 88 40"
      width="74"
      height="34"
      aria-label="AWS"
      role="img"
    >
      <text
        x="4"
        y="24"
        fill={textFill}
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="700"
        fontSize="24"
        letterSpacing="-0.5"
      >
        aws
      </text>
      <path
        d="M8 29c12 7.5 29 7.5 41 0"
        stroke="#FF9900"
        strokeWidth="2.8"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M44 26l6 2.2-2.5 5.2"
        stroke="#FF9900"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { resolvedMode, setTheme } = useThemeSettings();

  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [account, setAccount] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    getSession()
      .then((session) => {
        if (!active) return;
        queryClient.setQueryData(["auth", "session"], session);
        router.replace(nextPath);
      })
      .catch(() => {
        if (active) {
          setCheckingSession(false);
        }
      });
    return () => {
      active = false;
    };
  }, [nextPath, queryClient, router]);

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const session = await login({
        account: account.trim(),
        username: username.trim(),
        password,
        remember,
      });
      queryClient.setQueryData(["auth", "session"], session);
      router.replace(nextPath);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setErrorMessage(
            err.message ||
              "Your authentication information is incorrect. Please try again.",
          );
        } else {
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage("Unable to sign in. Please try again.");
      }
      setSubmitting(false);
    }
  };

  const handleRegister = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const session = await registerAccount({
        account_alias: account.trim(),
        username: username.trim(),
        display_name: displayName.trim() || undefined,
        password,
      });
      queryClient.setQueryData(["auth", "session"], session);
      router.replace(nextPath);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to create account. Please try again.");
      }
      setSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <main aria-label="Sign in" className={styles.loginPage}>
        <Box textAlign="center" padding="xxxl" color="text-body-secondary">
          Checking session...
        </Box>
      </main>
    );
  }

  const isDark = resolvedMode === "dark";

  return (
    <main aria-label="Sign in" className={styles.loginPage}>
      <header className={styles.topBar}>
        <a href="/login" className={styles.awsLogoLink} aria-label="AWS Home">
          <AwsWordmark isDark={isDark} />
        </a>
        <button
          type="button"
          className={styles.themeToggleBtn}
          onClick={() => setTheme(isDark ? "light" : "dark")}
          aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
        >
          <span aria-hidden="true">{isDark ? "☀" : "☾"}</span>
          <span>{isDark ? "Light mode" : "Dark mode"}</span>
        </button>
      </header>

      <div className={styles.mainContainer}>
        <div className={styles.splitCard}>
          <section className={styles.formPane} aria-label="Authentication form">
            <SpaceBetween size="m">
              <div>
                <Box variant="h1" fontSize="heading-xl" fontWeight="bold">
                  {mode === "signin" ? "Sign in" : "Create AWS account"}
                </Box>
                <Box variant="p" color="text-body-secondary">
                  {mode === "signin"
                    ? "IAM user"
                    : "Create an isolated account with Route 53 resources"}
                </Box>
              </div>

              {errorMessage && (
                <Alert type="error" header="There was a problem">
                  {errorMessage}
                </Alert>
              )}

              {mode === "signin" ? (
                <form onSubmit={handleSignIn}>
                  <SpaceBetween size="m">
                    <FormField label="Account ID (12 digits) or account alias">
                      <Input
                        value={account}
                        onChange={({ detail }) => setAccount(detail.value)}
                        placeholder="123456789012"
                        autoComplete="organization"
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="IAM user name">
                      <Input
                        value={username}
                        onChange={({ detail }) => setUsername(detail.value)}
                        placeholder="admin"
                        autoComplete="username"
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="Password">
                      <div className={styles.passwordWrapper}>
                        <div className={styles.passwordInputGrow}>
                          <Input
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={({ detail }) => setPassword(detail.value)}
                            autoComplete="current-password"
                            disabled={submitting}
                          />
                        </div>
                        <div className={styles.passwordToggleBtn}>
                          <Button
                            formAction="none"
                            iconName={showPassword ? "unlocked" : "lock-private"}
                            ariaLabel={
                              showPassword ? "Hide password" : "Show password"
                            }
                            onClick={() => setShowPassword((prev) => !prev)}
                          />
                        </div>
                      </div>
                    </FormField>

                    <Checkbox
                      checked={remember}
                      onChange={({ detail }) => setRemember(detail.checked)}
                      disabled={submitting}
                    >
                      Remember this account
                    </Checkbox>

                    <Button
                      variant="primary"
                      formAction="submit"
                      loading={submitting}
                      disabled={
                        !account.trim() || !username.trim() || !password
                      }
                      fullWidth
                    >
                      Sign in
                    </Button>
                  </SpaceBetween>
                </form>
              ) : (
                <form onSubmit={handleRegister}>
                  <SpaceBetween size="m">
                    <FormField
                      label="Account alias"
                      description="Lowercase alias for your new 12-digit AWS account."
                    >
                      <Input
                        value={account}
                        onChange={({ detail }) => setAccount(detail.value)}
                        placeholder="my-team"
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="IAM user name">
                      <Input
                        value={username}
                        onChange={({ detail }) => setUsername(detail.value)}
                        placeholder="alice"
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField label="Display name - optional">
                      <Input
                        value={displayName}
                        onChange={({ detail }) => setDisplayName(detail.value)}
                        placeholder="Alice"
                        disabled={submitting}
                      />
                    </FormField>

                    <FormField
                      label="Password"
                      description="Minimum 6 characters."
                    >
                      <div className={styles.passwordWrapper}>
                        <div className={styles.passwordInputGrow}>
                          <Input
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={({ detail }) => setPassword(detail.value)}
                            autoComplete="new-password"
                            disabled={submitting}
                          />
                        </div>
                        <div className={styles.passwordToggleBtn}>
                          <Button
                            formAction="none"
                            iconName={showPassword ? "unlocked" : "lock-private"}
                            ariaLabel={
                              showPassword ? "Hide password" : "Show password"
                            }
                            onClick={() => setShowPassword((prev) => !prev)}
                          />
                        </div>
                      </div>
                    </FormField>

                    <Button
                      variant="primary"
                      formAction="submit"
                      loading={submitting}
                      disabled={
                        account.trim().length < 2 ||
                        !username.trim() ||
                        password.length < 6
                      }
                      fullWidth
                    >
                      Create account
                    </Button>
                  </SpaceBetween>
                </form>
              )}

              {SHOW_DEMO_HINT && mode === "signin" && (
                <div className={styles.demoBox}>
                  <strong>Demo access</strong> — Account{" "}
                  <code>123456789012</code> (<code>demo-account</code>) · user{" "}
                  <code>admin</code> · password <code>Route53Demo!23</code>
                </div>
              )}

              <div className={styles.dividerRow}>
                <span className={styles.dividerLine} />
                <span>
                  {mode === "signin" ? "New to AWS?" : "Already have an account?"}
                </span>
                <span className={styles.dividerLine} />
              </div>

              {mode === "signin" ? (
                <Button
                  formAction="none"
                  fullWidth
                  onClick={() => {
                    setErrorMessage(null);
                    setMode("register");
                  }}
                >
                  Create a new AWS account
                </Button>
              ) : (
                <Button
                  formAction="none"
                  fullWidth
                  onClick={() => {
                    setErrorMessage(null);
                    setMode("signin");
                  }}
                >
                  Back to Sign in
                </Button>
              )}
            </SpaceBetween>
          </section>

          <aside className={styles.heroPane} aria-label="Amazon Route 53 overview">
            <div>
              <h2 className={styles.heroTitle}>Amazon Route 53</h2>
              <p className={styles.heroCopy}>
                A highly available and scalable cloud Domain Name System (DNS)
                web service. Manage hosted zones and DNS records in one place.
              </p>
            </div>
          </aside>
        </div>
      </div>

      {/* UNVERIFIED-UI: Mocked AWS sign-in footer links */}
      <footer className={styles.footerBar}>
        © 2026, Amazon Web Services, Inc. or its affiliates. · Privacy · Terms
      </footer>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <Box textAlign="center" padding="xxxl" color="text-body-secondary">
          Loading...
        </Box>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
