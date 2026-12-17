import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Loader2, PenLine, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { companyPageHref, getMyCompany } from "@/lib/api/employerCompany";
import type { PageTasks } from "@/lib/companyCreation";
import type { PageGoal } from "@/lib/pageGoals";
import PageGoalActions from "./PageGoalActions";

export interface PublishedPage {
  name: string;
  goal?: PageGoal;
  firstRole?: string;
  website?: string;
  href: string | null;
  remaining: PageTasks;
}

const nextSteps = [
  { icon: PenLine, label: "Complete your profile", description: "Add a description, cover image and benefits.", to: "/employers/company" },
  { icon: Users, label: "Invite teammates", description: "Invite colleagues and assign their roles.", to: "/employers/team" },
  { icon: ShieldCheck, label: "Verify your company", description: "Verify before posting jobs or contacting candidates.", to: "/employers/onboarding?step=verify" },
];

export default function CompanyCreated({ page, busy, onRetry }: {
  page: PublishedPage;
  busy: boolean;
  onRetry: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  // Pages without a Latin-letter address can still be visited by profile ID.
  const fallback = useQuery({
    queryKey: ["published-company", page.name],
    queryFn: getMyCompany,
    enabled: !page.href,
    gcTime: 0,
  });
  const href = page.href || (fallback.data && companyPageHref(fallback.data));
  const { finish, logo, tagline, companyDescription } = page.remaining;
  const unsaved = [logo && "logo", tagline && "tagline", companyDescription && "description"].filter(Boolean).join(", ");

  return (
    <div className="mx-auto max-w-xl px-5 pb-16 pt-8">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
        <Check className="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 ref={title} tabIndex={-1} className="mt-5 break-words text-center text-3xl font-bold tracking-tight outline-none">
        {page.name} is live
      </h1>
      <p className="mt-2 text-center text-sm text-muted-foreground">Your page is public on Coral.</p>
      {busy ? (
        <p role="status" className="mt-6 flex items-center justify-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" /> Finishing page setup…
        </p>
      ) : (
        <>
          {(unsaved || finish) && (
            <div role="alert" className="mt-6 space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
              {unsaved && <p>We couldn't save your {unsaved}. You can retry or add it later in the editor.</p>}
              {finish && <p>We couldn't finish setting up your dashboard. Retry to refresh your access.</p>}
              <Button variant="outline" size="sm" onClick={onRetry}>Retry remaining steps</Button>
            </div>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {href && <Button asChild><Link to={href}>View page <ArrowRight /></Link></Button>}
            {fallback.isError && !href && <Button onClick={() => fallback.refetch()}>Retry page link</Button>}
            {!finish && <Button variant="outline" asChild><Link to="/employers/dashboard">Go to dashboard</Link></Button>}
          </div>
          {!finish && page.goal && (
            <div className="mt-7">
              <PageGoalActions goal={page.goal} href={href} website={page.website} firstRole={page.firstRole} />
            </div>
          )}
          {!finish && (
            <div className="mt-5 divide-y rounded-2xl border">
              {nextSteps.filter((item) => page.goal !== "hire" || item.icon !== ShieldCheck).map(({ icon: Icon, label, description, to }) => (
                <Link key={to} to={to} className="group flex items-center gap-4 px-4 py-4 hover:bg-muted/40 sm:px-6">
                  <Icon className="h-5 w-5 shrink-0 text-coral-dark" aria-hidden="true" />
                  <span className="flex-1">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className="text-sm text-muted-foreground">{description}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
