"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";

import { AskProvider } from "@/components/ask";
import { ApiError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n";
import { readPref } from "@/lib/prefs";
import { initializeDb } from "@/lib/db";

export function applyTheme(theme: string | null) {
  const dark = theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            refetchOnWindowFocus: true,
            // Auth and permission errors will not fix themselves by retrying.
            retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
          },
        },
      }),
  );
  useEffect(() => {
    initializeDb().catch(console.error);
  }, []);
  useEffect(() => {
    applyTheme(readPref("theme"));
    const media = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme(readPref("theme"));
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return (
    <QueryClientProvider client={client}>
      <I18nProvider>
        <AskProvider>{children}</AskProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
