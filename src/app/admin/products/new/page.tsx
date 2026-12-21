import type { Metadata } from "next";
import { ProductEditor } from "@/components/admin/product-editor";
import { requireAdmin } from "@/lib/auth/session";
import { mn } from "@/lib/i18n/mn";
import { listCategoriesForAdmin } from "@/server/admin/queries";

export const metadata: Metadata = { title: mn.admin.product.newTitle, robots: { index: false, follow: false } };

export default async function NewProductPage() {
  await requireAdmin("/admin/products/new");
  const categories = await listCategoriesForAdmin();
  return <ProductEditor categories={categories} initial={null} />;
}
