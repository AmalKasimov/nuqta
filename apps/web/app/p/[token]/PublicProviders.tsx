"use client";
import type { ReactNode } from "react";
import { ToastProvider } from "@nuqta/ui-kit";
import { ApiProvider } from "@/lib/app/ApiProvider";

export function PublicProviders({ children }: { children: ReactNode }) {
  return (
    <ApiProvider>
      <ToastProvider>{children}</ToastProvider>
    </ApiProvider>
  );
}
