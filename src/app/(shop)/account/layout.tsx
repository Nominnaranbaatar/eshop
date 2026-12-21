/** Layout is presentation only — it does NOT protect anything (each page calls requireUser). */
export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 sm:px-6">{children}</main>;
}
