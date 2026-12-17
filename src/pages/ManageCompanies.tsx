import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, ExternalLink, EyeOff, Pencil, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import Header from "@/components/Header";
import { EmployerAuthGate } from "@/components/employer-dashboard/Layout/EmployerAuthGate";
import ManagedPageForm from "@/components/employer-dashboard/ManagedPageForm";
import PageGoalActions from "@/components/employer-dashboard/PageGoalActions";
import { savedGoal } from "@/lib/pageGoals";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { companyPageHref } from "@/lib/api/employerCompany";
import { managedPagesQuery, pageTypes, setPageVisibility, type ManagedPage } from "@/lib/api/managedPages";
import { cn } from "@/lib/utils";

function Logo({ page }: { page: ManagedPage }) {
  const { companyLogo } = page.profile;
  return companyLogo
    ? <img className="h-full w-full object-contain" alt="" src={companyLogo} />
    : <Building2 className="h-1/2 w-1/2 text-muted-foreground" aria-hidden="true" />;
}

function PageActions({ page, childrenPages }: { page: ManagedPage; childrenPages: ManagedPage[] }) {
  const client = useQueryClient();
  const { user } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const { companyId, profile, deactivated, primary } = page;
  const goal = savedGoal(user?.id, companyId, page.kind, primary);
  const hidden = profile.visibility === "private";
  const visible = !hidden && !deactivated;
  const href = companyPageHref(profile);
  const visibility = useMutation({
    mutationFn: () => setPageVisibility(companyId, hidden ? "public" : "private"),
    onSuccess: (saved) => {
      const queryKey = managedPagesQuery(user?.id).queryKey;
      client.setQueryData<ManagedPage[]>(queryKey, (pages) => pages?.map((p) => p.companyId === companyId ? saved : p));
      void client.invalidateQueries({ queryKey });
      setConfirming(false);
      toast.success(saved.profile.companyName + (hidden ? " is public" : " is now private"));
    },
  });
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm sm:p-8" aria-label="Selected page">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/20 p-1"><Logo page={page} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
            {pageTypes[page.kind]}
            <span className={cn("rounded-full bg-muted px-2.5 py-1 capitalize", visible && profile.visibility === "public" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}>
              {deactivated ? "Deactivated" : profile.visibility}
            </span>
          </div>
          <h2 className="mt-1 break-words text-2xl font-bold tracking-tight">{profile.companyName}</h2>
          {page.parentCompanyId && <Link className="text-sm text-link hover:underline" to={"/companies/manage/" + page.parentCompanyId}>A showcase of {page.parentName}</Link>}
        </div>
      </div>
      {profile.tagline && <p className="mt-5 break-words">{profile.tagline}</p>}
      <p className="mt-3 break-words text-sm text-muted-foreground">{[profile.industry, profile.headquarters, profile.companySize && profile.companySize + " employees"].filter(Boolean).join(" · ")}</p>
      <p className="mt-3 flex items-center gap-2 text-sm"><Users className="h-4 w-4" />{page.followerCount.toLocaleString()} {page.followerCount === 1 ? "follower" : "followers"}</p>
      <p className="mt-3 break-all text-sm text-muted-foreground">{window.location.host}{href}</p>
      <div className="mt-6 flex flex-wrap gap-2 border-t pt-6">
        {!deactivated && <Button asChild><Link to={primary ? "/employers/company" : "/companies/manage/" + companyId + "/edit"}><Pencil className="h-4 w-4" /> Edit page</Link></Button>}
        {visible && <Button asChild variant="outline"><Link to={href}>View page <ExternalLink className="h-4 w-4" /></Link></Button>}
        {primary && <Button asChild variant="outline"><Link to="/employers/dashboard">Hiring workspace</Link></Button>}
        {!primary && !deactivated && <Button variant="ghost" onClick={() => setConfirming(true)} disabled={confirming}>
          {!hidden && <EyeOff className="h-4 w-4" />}{hidden ? "Publish page" : "Make private"}
        </Button>}
      </div>
      {confirming && <div className="mt-4 space-y-3 rounded-xl bg-muted/50 p-4 text-sm">
        <p>{hidden ? "Publish " : "Hide "}<strong>{profile.companyName}</strong>{hidden
          ? " so anyone can find and visit this page?" : " from the directory and visitors, including people with a direct link?"}</p>
        {childrenPages.length > 0 && <p>Showcase pages keep their own visibility settings.</p>}
        {visibility.isError && <p role="alert" className="text-red-600">{visibility.error.message}</p>}
        <div className="flex gap-2">
          <Button size="sm" disabled={visibility.isPending} onClick={() => visibility.mutate()}>{hidden ? "Publish" : "Make private"}</Button>
          <Button size="sm" variant="outline" disabled={visibility.isPending} onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
      </div>}
      {goal && !deactivated && <div className="mt-5">
        <PageGoalActions goal={goal} website={profile.companyWebsite} href={visible ? href : null}
          parentId={page.parentCompanyId} editor={primary ? undefined : "/companies/manage/" + companyId + "/edit"} />
      </div>}
      {!primary && <p className="mt-5 text-sm leading-6 text-muted-foreground">This page has its own profile and followers. Jobs and candidates stay in your hiring workspace.</p>}
      {page.kind !== "SHOWCASE" && !deactivated && (childrenPages.length > 0 || profile.visibility === "public") && (
        <div className="mt-6 space-y-3 border-t pt-5">
          <h3 className="font-semibold">Showcase pages</h3>
          {childrenPages.map((child) => <Link key={child.companyId} to={"/companies/manage/" + child.companyId} className="flex items-center justify-between gap-2 text-sm hover:underline">
            <span className="truncate">{child.profile.companyName}</span><ChevronRight className="h-4 w-4" />
          </Link>)}
          {profile.visibility === "public" && <Link to={"/companies/create?goal=showcase&parent=" + companyId} className="inline-flex items-center gap-1 text-sm font-medium text-link hover:underline"><Plus className="h-4 w-4" /> Add a showcase page</Link>}
        </div>
      )}
    </section>
  );
}

function Pages({ editing }: { editing: boolean }) {
  const { user } = useAuth();
  const { companyId } = useParams();
  const query = useQuery(managedPagesQuery(user?.id));
  const pages = query.data ?? [];
  const selected = companyId ? pages.find((p) => p.companyId === companyId) : pages[0];
  if (query.isLoading) return <p role="status" className="p-12 text-center">Loading your pages…</p>;
  if (query.isError) return <div className="space-y-4 p-12 text-center"><p role="alert">{query.error.message}</p><Button onClick={() => query.refetch()}>Try again</Button></div>;
  if (editing && selected && !selected.primary && !selected.deactivated) {
    return <ManagedPageForm key={user?.id + selected.companyId} page={selected} kind={selected.kind} />;
  }
  return (
    <main className="mx-auto max-w-[1120px] px-4 py-10 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Manage pages</h1>
        <Button asChild><Link to="/companies/create"><Plus className="h-4 w-4" /> Create page</Link></Button>
      </div>
      {!pages.length ? <p className="mt-8 rounded-xl border p-6">You don’t manage any pages yet. Create a page or ask an owner to make you an admin.</p> :
        <div className="mt-8 grid items-start gap-6 md:grid-cols-[minmax(230px,1fr)_2fr]">
          <nav aria-label="Switch pages" className="max-h-64 space-y-1 overflow-y-auto rounded-2xl border bg-card p-2 md:max-h-[70vh]">
            {pages.map((page) => <Link key={page.companyId} to={"/companies/manage/" + page.companyId}
              aria-current={selected?.companyId === page.companyId ? "page" : undefined}
              className="flex items-center gap-3 rounded-xl border border-transparent p-3 hover:bg-muted/60 aria-[current=page]:border-primary/20 aria-[current=page]:bg-primary/5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-background p-0.5"><Logo page={page} /></span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{page.profile.companyName}</span>
                <span className="block truncate text-xs text-muted-foreground">{page.primary ? "Hiring workspace" : pageTypes[page.kind]}</span>
              </span>
            </Link>)}
          </nav>
          {selected ? <PageActions key={selected.companyId} page={selected} childrenPages={pages.filter((p) => p.parentCompanyId === selected.companyId)} /> :
            <p role="alert">This page is unavailable or you no longer manage it. Select a different page.</p>}
        </div>}
    </main>
  );
}

export default function ManageCompanies({ editing = false }: { editing?: boolean }) {
  useDocumentTitle(editing ? "Edit page" : "Manage pages");
  return <div className="min-h-screen bg-background"><Header /><div className="pt-16">
    <EmployerAuthGate><Pages editing={editing} /></EmployerAuthGate>
  </div></div>;
}
