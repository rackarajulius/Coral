import { ArrowRight, PenSquare, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { COMMUNITY_TAB } from "@/lib/communityTab";
import heroBg from "@/assets/dashboard-hero.jpg";
import { pageGoals, type PageGoal } from "@/lib/pageGoals";

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
};

interface HeroBannerProps {
  goal?: PageGoal;
  companyId?: string;
  /** Null until the company has been named — never a stand-in name. */
  companyName: string | null;
  /**
   * False only while we genuinely don't know yet: a first visit with nothing
   * cached and the fetch still in flight. Without it, "unnamed" and "not
   * loaded yet" look identical and the heading flickers through the empty
   * state on the way to the real name.
   */
  knowsCompany?: boolean;
  /** Empty when we don't know it; the greeting then carries no name. */
  userName: string;
  summary: string;
  bannerUrl?: string | null;
  tagline?: string | null;
  /**
   * The company this person can post as, when they can — owners and admins
   * of a live page. Opens the community composer already in its name.
   */
  postAsName?: string | null;
}

const HeroBanner = ({
  goal,
  companyId,
  companyName,
  knowsCompany = true,
  userName,
  summary,
  bannerUrl,
  tagline,
  postAsName,
}: HeroBannerProps) => (
  <section
    className="relative overflow-hidden rounded-3xl border border-border"
    aria-label="Welcome banner"
  >
    <img
      src={bannerUrl || heroBg}
      alt=""
      aria-hidden="true"
      className="absolute inset-0 h-full w-full object-cover"
    />
    <div className="absolute inset-0 bg-gradient-to-r from-[hsl(239_84%_15%/0.95)] via-[hsl(239_84%_22%/0.85)] to-[hsl(239_84%_30%/0.55)]" />
    <div className="relative p-6 sm:p-8 lg:p-12">
      {/* "Good morning, John" where John is a fixture is worse than no name,
          so the greeting simply stops when we don't know who is reading. */}
      <p className="text-sm font-medium text-white/50 mb-2 tracking-wide">
        {getGreeting()}
        {userName ? `, ${userName}` : ""}
      </p>
      {/* Their own dashboard is true whatever the company is called. A
          stand-in company name is not, and FinishSetupCard below already
          prompts for the real one. While we don't yet know which it is, a
          placeholder block holds the space rather than asserting either and
          then swapping. */}
      <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-white tracking-tight max-w-3xl">
        {knowsCompany ? (
          companyName ?? "Your dashboard"
        ) : (
          <span
            className="inline-block h-[1em] w-64 max-w-full animate-pulse rounded-lg bg-white/15 align-middle"
            aria-label="Loading your company"
          />
        )}
      </h1>
      {tagline && (
        <p className="mt-2 text-sm md:text-base text-white/80 max-w-2xl">{tagline}</p>
      )}
      <p className="mt-3 text-base md:text-lg text-white/70 max-w-2xl">
        {goal ? pageGoals[goal].dashboard : "Track performance, take quick actions, and upgrade when you want faster reach."}
      </p>
      <p className="mt-2 text-sm text-white/40">{summary}</p>

      <div className="mt-7 flex flex-wrap items-center gap-2.5">
        <Button size="sm" className="rounded-full bg-white text-gray-900 hover:bg-white/90 shadow-lg" asChild>
          {goal && goal !== "hire" && companyId ?
            <Link to={"/companies/manage/" + companyId}>Manage page <ArrowRight className="h-4 w-4" /></Link> :
            <Link to="/employers/jobs">Manage jobs <ArrowRight className="h-4 w-4" /></Link>}
        </Button>
        <Button size="sm" className="rounded-full bg-white/10 text-white border border-white/20 backdrop-blur-md hover:bg-white/20" asChild>
          <Link to="/employers/candidates">Review applicants</Link>
        </Button>
        {postAsName && (
          <Button size="sm" className="rounded-full bg-white/10 text-white border border-white/20 backdrop-blur-md hover:bg-white/20" asChild>
            {/* In the community's own tab, like every way into it. */}
            <Link to="/community?compose=company" target={COMMUNITY_TAB}>
              <PenSquare className="h-4 w-4" /> Post as {postAsName}
            </Link>
          </Button>
        )}
        <Button size="sm" variant="outline" className="rounded-full bg-transparent text-white border-white/30 hover:bg-white/10 hover:text-white" asChild>
          <Link to="/employers/hiring"><Sparkles className="h-4 w-4" /> Try Talent Scout</Link>
        </Button>
        <Button size="sm" variant="outline" className="rounded-full bg-transparent text-white border-white/30 hover:bg-white/10 hover:text-white" asChild>
          <Link to="/employers/pricing">Upgrade</Link>
        </Button>
      </div>
    </div>
  </section>
);

export default HeroBanner;
