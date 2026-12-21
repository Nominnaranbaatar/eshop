import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductEditor } from "@/components/admin/product-editor";
import { requireAdmin } from "@/lib/auth/session";
import { getProductForm, listCategoriesForAdmin } from "@/server/admin/queries";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/products/${encodeURIComponent(id)}`);
  if (!/^\d{1,10}$/.test(id)) notFound();
  const [product, categories] = await Promise.all([getProductForm(Number(id)), listCategoriesForAdmin()]);
  if (!product) notFound();
  return <ProductEditor categories={categories} initial={product} />;
}
