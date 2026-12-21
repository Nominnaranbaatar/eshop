import Link from "next/link";
import { mn } from "@/lib/i18n/mn";

export default function OrderNotFound() {
  return (
    <section className="space-y-3 py-12 text-center">
      <h1 className="text-3xl">{mn.account.orderNotFound}</h1>
      <Link href="/account" className="text-sm underline-offset-4 hover:underline">
        {mn.account.title}
      </Link>
    </section>
  );
}
