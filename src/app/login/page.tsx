import { Layers2, Route } from "lucide-react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="hidden flex-col justify-between border-r border-border bg-[#edf3ef] p-14 lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-white">
            <Layers2 aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold">
            IHCL S&S
            <br />
            <span className="font-normal text-muted-foreground">
              Control Tower
            </span>
          </p>
        </div>
        <div className="max-w-lg">
          <Route className="mb-7 size-9 text-primary" aria-hidden="true" />
          <h2 className="text-5xl font-semibold leading-tight tracking-tight">
            Clear ownership.
            <br />
            Confident delivery.
          </h2>
          <p className="mt-6 text-base leading-8 text-muted-foreground">
            Know who owns the work and who needs to take the next step.
          </p>
        </div>
        <span />
      </section>
      <section className="flex items-center justify-center p-6 py-12 sm:p-12">
        <div className="w-full max-w-sm">
          <p className="mb-12 text-sm font-semibold text-primary lg:hidden">
            IHCL S&S Control Tower
          </p>
          <h1 className="mb-8 text-3xl font-semibold tracking-tight">
            Sign in
          </h1>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
