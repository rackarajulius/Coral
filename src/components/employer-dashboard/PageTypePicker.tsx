import type { ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BriefcaseBusiness, ChevronRight, GraduationCap, Layers3, Megaphone, Store } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { managedPagesQuery } from "@/lib/api/managedPages";
import { destinationFor, goalFromRoute, goalKeys, pageGoals, rememberGoal, type PageGoal } from "@/lib/pageGoals";
import CompanyDetailsForm from "./CompanyDetailsForm";
import ManagedPageForm from "./ManagedPageForm";

const icons = {
  hire: [BriefcaseBusiness, "bg-orange-500/10 text-orange-700 dark:text-orange-300"],
  brand: [Megaphone, "bg-rose-500/10 text-rose-700 dark:text-rose-300"],
  services: [Store, "bg-teal-500/10 text-teal-700 dark:text-teal-300"],
  education: [GraduationCap, "bg-blue-500/10 text-blue-700 dark:text-blue-300"],
  showcase: [Layers3, "bg-violet-500/10 text-violet-700 dark:text-violet-300"],
} as const;

export default function PageTypePicker(props: ComponentProps<typeof CompanyDetailsForm>) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const existing = !!props.state.hasCompany;
  const selected = goalFromRoute(params.get("goal"), params.get("type"));
  const pages = useQuery({ ...managedPagesQuery(user?.id), enabled: !!user?.id && (existing || selected === "showcase") });
  const parents = (pages.data ?? []).filter((p) => !p.deactivated && p.kind !== "SHOWCASE" && p.profile.visibility === "public");
  const parent = selected === "showcase" && !pages.isError ? parents.find((p) => p.companyId === params.get("parent")) : undefined;

  function choose(goal: PageGoal) {
    if (goal === "showcase" && parents.length === 1) setParams({ goal, parent: parents[0].companyId });
    else setParams({ goal });
  }

  if (selected) {
    const target = destinationFor(selected, existing);
    const kind = pageGoals[selected].kind;
    return (
      <>
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-5 text-sm sm:px-8">
          <span className="font-semibold">{pageGoals[selected].label}</span>
          <button disabled={props.busy} className="text-link hover:underline" onClick={() => setParams({})}>Change goal</button>
          {parent && parents.length > 1 &&
            <button className="text-link hover:underline" onClick={() => setParams({ goal: selected })}>Change parent</button>}
        </div>
        {target === "workspace" ? (
          <section className="mx-auto max-w-[1120px] space-y-5 px-4 py-8 sm:px-8">
            <h1 className="text-3xl font-bold tracking-tight">Hire with {user?.company?.name || "your current team"}</h1>
            <p className="max-w-xl leading-7 text-muted-foreground">Your account already has a hiring workspace. Jobs, applications and interviews stay there. Additional pages can have their own profiles and followers.</p>
            <div className="flex flex-wrap gap-3">
              <Button asChild><Link to="/employers/dashboard" onClick={() => rememberGoal(user?.id, user?.company?.id, "hire")}>Open hiring workspace <ArrowRight className="h-4 w-4" /></Link></Button>
              <Button variant="outline" onClick={() => choose("brand")}>Create a separate public page</Button>
            </div>
          </section>
        ) : target === "parent" && !parent ? (
          <section className="mx-auto max-w-[1120px] space-y-4 px-4 py-8 sm:px-8">
            <h1 className="text-3xl font-bold tracking-tight">Which page will this showcase belong to?</h1>
            {pages.isLoading ? <p role="status">Loading your pages…</p> : pages.isError ?
              <Button variant="outline" onClick={() => pages.refetch()}>Retry loading your pages</Button> :
              !parents.length ? <>
                <p className="max-w-xl leading-7 text-muted-foreground">A showcase needs a public company or institution page you manage. Set up the parent first, then choose “Add a showcase page” in Manage pages.</p>
                <div className="flex flex-wrap gap-3">
                  <Button onClick={() => choose("brand")}>Create a company page</Button>
                  <Button variant="outline" onClick={() => choose("education")}>Create an institution page</Button>
                  {existing && <Button variant="ghost" asChild><Link to="/companies/manage">Manage pages</Link></Button>}
                </div>
              </> :
              parents.map((p) => (
                <button key={p.companyId} onClick={() => setParams({ goal: selected, parent: p.companyId })}
                  className="flex w-full max-w-xl items-center justify-between gap-3 rounded-xl border p-4 text-left font-semibold hover:border-primary">
                  {p.profile.companyLogo && <img src={p.profile.companyLogo} alt="" className="h-10 w-10 rounded-lg object-contain" />}
                  <span className="min-w-0 flex-1 truncate">{p.profile.companyName}
                    {p.profile.slug && <span className="block text-xs font-normal text-muted-foreground">/company/{p.profile.slug}</span>}
                  </span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ))}
          </section>
        ) : target === "first"
          ? <CompanyDetailsForm {...props} kind={kind} goal={selected} key={selected} />
          : <ManagedPageForm key={selected + parent?.companyId} kind={kind} goal={selected} parent={parent} />}
      </>
    );
  }

  return (
    <section className="mx-auto grid max-w-[1120px] items-start gap-7 px-4 pb-16 pt-7 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16 lg:pt-14">
      <div className="lg:pt-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-coral-dark dark:text-orange-300">
          <span className="h-0.5 w-7 bg-coral" /> Coral pages
        </div>
        <h1 className="max-w-md text-balance text-4xl font-bold leading-[1.1] tracking-tight lg:text-5xl">
          What do you want to do <span className="gradient-text">first?</span>
        </h1>
        <p className="mt-4 max-w-md leading-7 text-muted-foreground">
          {existing ? "Add a public page or get back to hiring with your current team." :
            "Pick a goal and we’ll tailor your page setup, preview and next steps."}
        </p>
        <Link to={existing ? "/companies/manage" : "/companies"} className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-link hover:underline">
          {existing ? "Manage existing pages" : "Find an existing company"} <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="space-y-3">
        {goalKeys.map((goal) => {
          const [Icon, tone] = icons[goal];
          return (
            <button key={goal} onClick={() => choose(goal)}
              className="group flex w-full items-center gap-3 rounded-2xl border bg-card p-4 text-left shadow-sm transition hover:border-coral/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-4 sm:px-5 sm:py-5">
              <span className={"shrink-0 rounded-xl p-3 " + tone}><Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold tracking-tight sm:text-lg">{pageGoals[goal].label}</span>
                <span className="mt-0.5 block text-sm leading-5 text-muted-foreground">
                  {goal === "hire" && existing ? "Open your existing hiring workspace." :
                    goal === "showcase" && !existing ? "Start with a public parent page." : pageGoals[goal].summary}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-coral" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </section>
  );
}
