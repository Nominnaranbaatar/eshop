import Link from "next/link";
import { SiteFooter } from "@/components/shop/site-footer";
import { SiteHeader } from "@/components/shop/site-header";
import { Button } from "@/components/ui/button";
import { mn } from "@/lib/i18n/mn";

/** Unmatched URLs and notFound() anywhere: shown with the shop header/footer so visitors can keep browsing. */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
        <p className="font-mono text-sm text-muted-foreground">404</p>
        <h1 className="text-4xl">{mn.notFound.title}</h1>
        <p className="text-muted-foreground">{mn.notFound.body}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button className="rounded-full px-6" nativeButton={false} render={<Link href="/" />}>
            {mn.notFound.back}
          </Button>
          <Button variant="outline" className="rounded-full px-6" nativeButton={false} render={<Link href="/products" />}>
            {mn.nav.shopAll}
          </Button>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
