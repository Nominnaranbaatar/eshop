import { Logo } from "@/components/shop/logo";
import { mn } from "@/lib/i18n/mn";

/** Two-column auth shell: image + quote on the left (desktop), form on the right. Static. */
export default function AuthLayout({ children }: LayoutProps<"/auth">) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-secondary lg:block">
        {/* Placeholder art until real photography is supplied */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,oklch(0.9_0.03_70),transparent_60%),radial-gradient(circle_at_80%_90%,oklch(0.78_0.06_60),transparent_55%)]" />
        <div className="relative flex h-full flex-col justify-between p-10">
          <Logo />
          <blockquote className="max-w-md space-y-3">
            <p className="font-heading text-3xl leading-snug">“{mn.auth.quote}”</p>
            <footer className="text-sm text-muted-foreground">— {mn.auth.quoteAuthor}</footer>
          </blockquote>
        </div>
      </aside>
      <main className="flex flex-col px-4 py-10 sm:px-10">
        <div className="lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">{children}</div>
      </main>
    </div>
  );
}
