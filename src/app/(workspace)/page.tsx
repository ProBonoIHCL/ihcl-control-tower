import Link from "next/link";
import { requireUser } from "@/lib/auth-session";
import {
  ArrowRight,
  ArrowUpRight,
  CircleCheck,
  CornerDownRight,
  Info,
  Route,
  UserRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { sections } from "@/lib/navigation";
import { canViewReports } from "@/lib/report-rules";

export default async function Home() {
  const user = await requireUser();
  return (
    <>
      <PageHeader
        eyebrow="A shared view. A clear next step."
        title="Welcome to your Control Tower"
        description="A simpler way for the S&S department to coordinate work, clarify responsibilities and keep delivery moving."
      />
      <section
        aria-labelledby="intro-title"
        className="relative grid overflow-hidden rounded-2xl border border-[#dce6e1] bg-[#edf3ef] lg:grid-cols-[1.2fr_1fr]"
      >
        <div className="p-7 sm:p-10 lg:py-12">
          <Badge className="border-primary/20 bg-white/70 text-primary">
            IHCL S&S Control Tower
          </Badge>
          <h2
            id="intro-title"
            className="mt-6 text-4xl font-semibold leading-[1.14] tracking-[-.045em] sm:text-5xl"
          >
            Clear ownership.
            <br />
            Confident delivery.
          </h2>
          <p className="mt-5 max-w-md text-sm leading-7 text-[#4e655a]">
            One shared workspace for projects, people and progress. Know what
            needs to happen next, and who will move it forward.
          </p>
          <Button asChild className="mt-7">
            <Link href="/my-work">
              Explore your workspace
              <ArrowRight />
            </Link>
          </Button>
        </div>
        <div className="flex items-center p-7 pt-0 sm:p-10 sm:pt-0 lg:pl-0 lg:pt-10">
          <div className="w-full rounded-xl border border-white bg-white/85 p-6 shadow-[0_10px_40px_-20px_#24665340]">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.15em] text-primary">
              <Route className="size-4" aria-hidden="true" />
              The principle behind the workspace
            </div>
            <h3 className="mt-4 text-xl font-semibold tracking-tight">
              Whose court is the ball in?
            </h3>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Every piece of work should have a clear owner and a clear next
              action.
            </p>
            <div className="mt-6 space-y-4 border-t border-border pt-5">
              <div className="flex gap-3">
                <UserRound
                  className="mt-0.5 size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold">Accountable owner</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    The person responsible for delivery.
                  </p>
                </div>
              </div>
              <div className="flex gap-3">
                <CornerDownRight
                  className="mt-0.5 size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold">Current action owner</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    The person who needs to take the next step.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section aria-labelledby="workspace-title" className="mt-10">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="workspace-title"
            className="text-lg font-semibold tracking-tight"
          >
            Your workspace
          </h2>
          <p className="text-xs text-muted-foreground">
            A place for every part of the working day
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sections
            .filter(
              (section) =>
                section.href !== "/" &&
                (section.href !== "/reports" || canViewReports(user)),
            )
            .map(({ href, title, icon: Icon, description }) => (
              <Link
                key={href}
                href={href}
                className="group rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                <Card className="h-full p-5 transition-colors group-hover:border-primary/40">
                  <div className="flex items-center justify-between">
                    <span className="flex size-10 items-center justify-center rounded-lg border border-border bg-muted/70">
                      <Icon
                        className="size-5 text-primary"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                    </span>
                    <ArrowUpRight
                      className="size-4 text-muted-foreground transition-colors group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="mt-5 text-sm font-semibold">{title}</h3>
                  <p className="mt-2 text-xs leading-6 text-muted-foreground">
                    {description}
                  </p>
                  <p className="mt-4 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Explore section
                  </p>
                </Card>
              </Link>
            ))}
          <div className="flex flex-col justify-center rounded-xl border border-dashed border-[#c6d6ce] bg-[#f0f5f2] p-5">
            <CircleCheck className="size-5 text-primary" aria-hidden="true" />
            <h3 className="mt-4 text-sm font-semibold">Built with purpose</h3>
            <p className="mt-2 text-xs leading-6 text-muted-foreground">
              Simple workflows. Visible handoffs. A shared understanding of what
              comes next.
            </p>
          </div>
        </div>
      </section>
      <div className="mb-4 mt-7 flex items-start gap-3 rounded-xl border border-border bg-white px-5 py-4">
        <Info
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="text-xs leading-6 text-muted-foreground">
          <strong className="font-medium text-foreground">
            The foundation is here.
          </strong>{" "}
          Projects, assignments, work reviews and task timers are ready to use.
          Reporting will arrive in a later milestone. Your workspace shows only
          real records you are authorized to access.
        </p>
      </div>
    </>
  );
}
