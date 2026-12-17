import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Copy, ExternalLink, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { companyWebsite } from "@/lib/companyCreation";
import { pageGoals, type PageGoal } from "@/lib/pageGoals";

interface Props {
  goal: PageGoal;
  href?: string | null;
  website?: string | null;
  firstRole?: string;
  // Additional pages always supply their scoped editor. They must never
  // link to a job draft or edit the current hiring identity.
  editor?: string;
  parentId?: string | null;
  verified?: boolean;
}

export default function PageGoalActions({ goal, href, website, firstRole, editor, parentId, verified }: Props) {
  const [copied, setCopied] = useState(false);
  const url = website && companyWebsite(website);
  const focus = pageGoals[goal];
  const hiring = goal === "hire" && !editor;
  const siteFocused = goal === "services" || goal === "education" || goal === "showcase";
  const linkLabel = goal === "education" ? "admissions link" : goal === "services" ? "portfolio link" : "product link";

  async function copyAddress() {
    if (!href) return;
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
      setCopied(true);
    } catch {
      toast.error("Couldn’t copy the link. Open the public page to copy its address.");
    }
  }

  return (
    <section aria-label="Your next step" className="space-y-3 rounded-2xl border border-coral/25 bg-coral/5 p-5 text-left">
      <h2 className="text-lg font-semibold tracking-tight">{focus.next}</h2>
      <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
        {hiring && verified ? "Draft your job with a clear pay range and the steps candidates can expect." :
          goal === "brand" && editor ? "Use a short story in your About section to show how your team works. Share the page with your community." :
          focus.tip}
      </p>
      <div className="flex flex-wrap gap-2">
        {hiring && <>
          {!verified && <Button asChild size="sm"><Link to="/employers/onboarding?step=verify"><ShieldCheck className="h-4 w-4" /> Verify company</Link></Button>}
          <Button asChild size="sm" variant={verified ? "default" : "outline"}>
            <Link to="/employers/jobs/post" state={firstRole ? { source: "page-setup", prefill: { title: firstRole } } : undefined}>
              <span className="max-w-[13rem] truncate">{firstRole ? "Draft " + firstRole : "Draft a job"}</span> <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </>}
        {goal === "brand" && <Button asChild size="sm">
          <Link to={editor || "/employers/onboarding?step=publicFace"}>{editor ? "Edit your story" : "Add culture and benefits"} <ArrowRight className="h-4 w-4" /></Link>
        </Button>}
        {siteFocused && (url ?
          <Button asChild variant="outline" size="sm"><a href={url} target="_blank" rel="noopener noreferrer">Check {linkLabel} <ExternalLink className="h-4 w-4" /></a></Button> :
          <Button asChild size="sm"><Link to={editor || "/employers/onboarding?step=company"}>Add {linkLabel} <ArrowRight className="h-4 w-4" /></Link></Button>)}
        {goal === "education" && <Button asChild variant="outline" size="sm">
          <Link to={editor || "/employers/onboarding?step=publicFace"}>Review programs</Link>
        </Button>}
        {goal === "showcase" && parentId && <Button asChild variant="outline" size="sm">
          <Link to={"/companies/manage/" + parentId}>Manage parent</Link>
        </Button>}
        {href && !hiring && <Button variant="outline" size="sm" onClick={copyAddress}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          <span aria-live="polite">{copied ? "Link copied" : "Copy page link"}</span>
        </Button>}
      </div>
    </section>
  );
}
