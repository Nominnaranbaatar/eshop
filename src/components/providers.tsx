"use client";

import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";

/** Light-only site: theme is forced; the espresso footer uses a scoped `.dark` class instead. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" forcedTheme="light" enableSystem={false} disableTransitionOnChange>
      {children}
      <Toaster position="bottom-center" />
    </ThemeProvider>
  );
}
