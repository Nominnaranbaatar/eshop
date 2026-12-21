import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminNav, AdminNavFrame } from "@/components/admin/admin-nav";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Presentation only — every admin page/action calls requireAdmin()/getApiAdmin() itself. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<AdminNavFrame path={null} />}>
        <AdminNav />
      </Suspense>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
