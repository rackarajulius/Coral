import { useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getMyEntitlements, refusalFor, type SeekerMetric } from "@/lib/api/entitlements";
import { isEntitlementError } from "@/lib/api/entitlementError";
import { useUpgradePrompt } from "@/stores/upgradePromptStore";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { createExternalApplication } from "@/lib/api/externalApplications";
import {
  Lock,
  Loader2,
  Wand2,
  FileText,
  Copy,
  Building2,
  ExternalLink,
  Search,
  MapPin,
  Wallet,
  UserPlus,
  Bookmark,
  BookmarkCheck,
  EyeOff,
  Clock,
} from "lucide-react";
import Header from "@/components/Header";
import { useAuth } from "@/contexts/AuthContext";
import { useAuthModal } from "@/contexts/AuthModalContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  runResumeMatch,
  scoreResumeMatch,
  generateCoverLetter,
  tailorResume,
  researchCompany,
  dismissMatch,
  undismissMatch,
  type MatchRunResult,
  type MatchSearch,
  type MatchedJob,
} from "@/lib/api/resumeMatcher";
import { MatchFilterBar } from "@/components/resumeMatcher/MatchFilterBar";
import { DockedMatchDrawer, MatchDrawerSheet, type MatchActions } from "@/components/resumeMatcher/MatchDrawer";
import { useWideLayout } from "@/hooks/useWideLayout";
import { SourceBadge } from "@/components/resumeMatcher/SourceBadge";
import CompanyLogo from "@/components/company/CompanyLogo";
import MatchScore, { MatchScorePending } from "@/components/jobs/MatchScore";
import ResumeMatcherLanding from "@/components/resumeMatcher/ResumeMatcherLanding";
import {
  DEFAULT_FILTERS,
  EMPLOYMENT_LABELS,
  WORKPLACE_LABELS,
  applyMatchFilters,
  postedAgo,
  type MatchFilters,
} from "@/lib/resumeMatcher/matchFilters";
import { useMatchSave } from "@/hooks/useMatchSave";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { CityAutocomplete } from "@/components/location/CityAutocomplete";
import { countryNameOf } from "@/lib/location/places";
import { MATCHER_PATH, handoffParams, readMatcherHandoff } from "@/lib/resumeMatcher/handoff";
import { JobsTabs } from "@/components/jobs/JobsTabs";
import { freshMatches, MATCH_FRESH_MS, matchKey, previewKey, searchKey } from "@/lib/resumeMatcher/prefetch";

/**
 * "Anywhere in Uganda, or type a city". Searches cover one country at a
 * time, so an empty box means anywhere in the person's country, not the world.
 */
function anywherePlaceholder(countryCode: string | undefined): string {
  const country = countryCode ? countryNameOf(countryCode) : undefined;
  return country ? `Anywhere in ${country}, or type a city` : "City, or leave blank for anywhere";
}

const ResumeMatcher = () => {
  useDocumentTitle("AI Job Match");
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { openAuth } = useAuthModal();
  const showUpgrade = useUpgradePrompt((s) => s.show);
  const queryClient = useQueryClient();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Sign-in comes back here with the search the link carried.
  const signInHere = () => openAuth({ redirectTo: `${MATCHER_PATH}${location.search}` });
  /** A search carried here from Find Jobs or the home page. Read once, when the page opens. */
  const [handoff] = useState(() => readMatcherHandoff(searchParams));
  const [searchInput, setSearchInput] = useState(handoff.search?.query ?? "");
  /** The location box, and the country of the city picked in it (none when typed freely). */
  const [locationInput, setLocationInput] = useState(handoff.search?.location ?? "");
  const [locationCountry, setLocationCountry] = useState<string | undefined>(handoff.search?.countryCode);
  const [locationTouched, setLocationTouched] = useState(handoff.search?.location !== undefined);
  /** The search that was run. Undefined when it matches the profile as it stands. */
  const [active, setActive] = useState<MatchSearch | undefined>(handoff.search);
  const [filters, setFilters] = useState<MatchFilters>(
    handoff.remote ? { ...DEFAULT_FILTERS, workplaces: ["remote"] } : DEFAULT_FILTERS,
  );
  /** Matches dismissed on this page; the server leaves them out of later searches. */
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());
  const promptedForUser = useRef<string | null>(null);

  // Only observe a preview started on Find Jobs. Direct links and specific
  // role/location searches go straight to the regular matcher.
  const userId = user?.id ?? "";
  const { dataUpdatedAt } = useQuery<MatchRunResult>({
    queryKey: previewKey(userId), queryFn: skipToken, gcTime: MATCH_FRESH_MS,
  });
  const preview = !active && userId && isAuthenticated && dataUpdatedAt
    ? freshMatches(queryClient, previewKey(userId))
    : undefined;

  /**
   * Runs for every signed-in job seeker. This page used to be a wall for anyone without
   * Premium, which would have denied free users the platform matching their
   * tier includes. The server decides which sources to search and says so.
   */
  const { data: run, isFetching, isPlaceholderData, isError, error, refetch } = useQuery({
    queryKey: matchKey(userId, active),
    initialData: preview?.previewOnly ? undefined : preview,
    initialDataUpdatedAt: preview ? dataUpdatedAt : undefined,
    queryFn: async ({ signal }) => {
      const data = await runResumeMatch(active, signal);
      void queryClient.invalidateQueries({ queryKey: ["entitlements"] });
      return data;
    },
    enabled: !!userId && isAuthenticated && !isAuthLoading,
    staleTime: MATCH_FRESH_MS,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[2] === user?.id ? previousData : undefined,
    // Each completed web search can consume allowance; retry explicitly.
    retry: false,
    refetchOnReconnect: false,
  });
  const showingPreview = !run && !!preview?.matches.length;
  const result = run ?? (showingPreview ? preview : undefined);

  // Web matching returns free platform results rather than throwing an
  // entitlement error. Open the same plan cards as other premium actions,
  // once per visit, and leave those free results available after dismissal.
  useEffect(() => {
    if (!isAuthenticated || isAuthLoading || !user?.id) return;
    if (location.state?.continueWithFreeMatches) {
      // Remember this choice even when a later search replaces the URL state.
      promptedForUser.current = user.id;
      return;
    }
    if (
      isFetching || isPlaceholderData || isError ||
      !result?.hasProfile || result.scope !== "platform" || result.webBlockedReason !== "PREMIUM_REQUIRED" ||
      promptedForUser.current === user.id
    ) return;

    promptedForUser.current = user.id;
    showUpgrade({
      code: "PREMIUM_REQUIRED",
      metric: "matcher.web",
      tier: "free",
      message: "Matches from across the web are part of Premium.",
    });
  }, [isAuthenticated, isAuthLoading, user?.id, isFetching, isPlaceholderData, isError, result, location.state, showUpgrade]);
  /**
   * The jobs come first, ranked by keywords, and their AI scores follow from
   * a second request, re-ranked. The page used to wait for the AI (about 7s
   * of a search) before showing anything.
   */
  const scoringPending = !!run?.matches.some((m) => m.scoringMode === "pending");
  useEffect(() => {
    if (!scoringPending || isFetching || isPlaceholderData || !user?.id) return;
    const key = matchKey(user.id, active);
    const controller = new AbortController();
    scoreResumeMatch(active, controller.signal).then(
      (scored) => queryClient.setQueryData(key, scored),
      () => {
        if (controller.signal.aborted) return;
        // Without them the keyword scores stand, and the page says so.
        queryClient.setQueryData<MatchRunResult>(key, (old) =>
          old && {
            ...old,
            matches: old.matches.map((m) => (m.scoringMode === "pending" ? { ...m, scoringMode: "heuristic" } : m)),
          },
        );
      },
    );
    return () => controller.abort();
  }, [scoringPending, isFetching, isPlaceholderData, user?.id, active, queryClient]);

  // AI scoring failed for the search, not just for one job it missed: one
  // keyword-scored card used to put the whole page under the notice below.
  const hasHeuristicScores =
    !!result?.matches.length && result.matches.every((match) => match.scoringMode === "heuristic");

  // The location box shows where the search looked — the profile's city at
  // first — until the person changes it themselves.
  useEffect(() => {
    if (locationTouched || result?.location === undefined) return;
    setLocationInput(result.location);
    setLocationCountry(result.countryCode);
  }, [result?.location, result?.countryCode, locationTouched]);

  const visible = useMemo(() => (result?.matches ?? []).filter((m) => !hiddenIds.has(m.id)), [result, hiddenIds]);
  const filtered = useMemo(() => applyMatchFilters(visible, filters), [visible, filters]);

  const setHidden = (id: string, hidden: boolean) =>
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });

  /**
   * Hides the match at once, with an undo. If the server can't record it, the
   * match comes back, since it would otherwise reappear on the next search.
   */
  const notInterested = (m: MatchedJob) => {
    setHidden(m.id, true);
    dismissMatch({ jobId: m.id, title: m.title, company: m.company }).then(
      () => {
        // A preview made before this dismissal must not reintroduce it on the next visit.
        void queryClient.invalidateQueries({ queryKey: previewKey(userId), refetchType: "none" });
        toast(`Hidden: ${m.title}`, {
          description: "You won't be shown this job again.",
          action: {
            label: "Undo",
            onClick: () => {
              setHidden(m.id, false);
              undismissMatch(m.id).catch((e: Error) => {
                setHidden(m.id, true);
                toast.error(e.message);
              });
            },
          },
        });
      },
      (e: Error) => {
        setHidden(m.id, false);
        toast.error(e.message);
      },
    );
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthLoading || isFetching) return;
    if (!isAuthenticated) {
      signInHere();
      return;
    }
    const next: MatchSearch = {
      query: searchInput.trim() || undefined,
      // Always sent, so an emptied box means anywhere rather than the profile's city.
      location: locationInput.trim(),
      countryCode: locationCountry,
    };
    if (active && searchKey(next).join("|") === searchKey(active).join("|")) {
      void refetch({ cancelRefetch: false });
      return;
    }
    // An explicit search refreshes even a recently visited query.
    void queryClient.invalidateQueries({
      queryKey: matchKey(userId, next),
      exact: true,
      refetchType: "none",
    });
    setActive(next);
    // The address names the search, so a reload or a shared link repeats it.
    const remoteOnly = filters.workplaces.length === 1 && filters.workplaces[0] === "remote";
    setSearchParams(handoffParams(next, remoteOnly), { replace: true });
  };

  if (!isAuthLoading && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <ResumeMatcherLanding onGetMatches={signInHere} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="pt-16">
        <JobsTabs />
      </div>
      {/* Wide enough for one column of cards beside the job details drawer. */}
      <main className="max-w-6xl mx-auto px-4 py-6">
        {/* Title */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground">Jobs matched to your resume</h1>
          <p className="text-muted-foreground mt-1">
            Roles ranked against your profile — jobs posted here, and from across the web with
            Premium. Search a specific role, or let us match you.
          </p>
        </div>

          <>
            {/* Search bar */}
            <form onSubmit={submitSearch} className="flex flex-col sm:flex-row sm:items-center gap-2 mb-6">
              <div className="flex sm:flex-[3] min-w-0 items-center h-11 rounded-full bg-card border border-border px-4 gap-2">
                <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Role"
                  placeholder="Search a role, e.g. “Product Designer” — or leave blank to match your resume"
                  className="border-0 bg-transparent px-0 h-auto shadow-none focus-visible:ring-0"
                />
              </div>
              <CityAutocomplete
                className="sm:flex-[2] min-w-0"
                value={locationInput}
                near={locationCountry ?? result?.countryCode}
                // An empty box searches the country sent with it, or else the
                // person's own, so it names which.
                placeholder={anywherePlaceholder(locationCountry ?? result?.homeCountryCode)}
                onChange={(text) => {
                  setLocationInput(text);
                  setLocationCountry(undefined);
                  setLocationTouched(true);
                }}
                onSelect={(city) => {
                  setLocationInput(city.label);
                  setLocationCountry(city.countryCode);
                  setLocationTouched(true);
                }}
              />
              <Button type="submit" variant="coral" className="rounded-full px-6" disabled={isFetching || isAuthLoading}>
                {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
              </Button>
            </form>

            {isAuthLoading ? (
              <Centered><Loader2 className="h-4 w-4 animate-spin" /> Loading…</Centered>
            ) : isError && !showingPreview ? (
              <Centered>
                <span className="text-destructive">{(error as Error)?.message || "Something went wrong."}</span>
                <Button variant="outline" disabled={isFetching} onClick={() => void refetch({ cancelRefetch: false })}>
                  {isFetching ? "Retrying…" : "Retry"}
                </Button>
              </Centered>
            ) : result && !result.hasProfile ? (
              <NoProfile />
            ) : isFetching && !result ? (
              <Centered>
                <Loader2 className="h-4 w-4 animate-spin" /> Finding matches…
              </Centered>
            ) : result ? (
              <>
                {result.scope === "platform" && result.webBlockedReason && (
                  <WebScopeNotice reason={result.webBlockedReason} />
                )}
                {showingPreview && (
                  <div role="status" className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
                    {isError ? <>
                      Showing earlier matches. Couldn’t finish the search.
                      <Button variant="outline" size="sm" onClick={() => void refetch({ cancelRefetch: false })}>Retry</Button>
                    </> : <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Showing matches while we check for more jobs…
                    </>}
                  </div>
                )}
                {hasHeuristicScores && !showingPreview && (
                  <p role="status" className="mb-5 rounded-2xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
                    AI scoring is temporarily unavailable. Results labeled “Keyword match” use overlap with your saved skills.
                  </p>
                )}
                {visible.length === 0 ? (
                  <NoMatches
                    query={result.query}
                    fromProfile={!active?.query}
                    searched={result.searchedSources ?? []}
                    unavailable={result.unavailableSources ?? []}
                  />
                ) : (
                  <>
                    {(result.unavailableSources?.length ?? 0) > 0 && (
                      <p role="status" className="mb-5 text-sm text-muted-foreground">
                        Some job sources didn't respond, so these results may be incomplete.
                      </p>
                    )}
                    {result.localQuery && result.localLanguage && (
                      // Otherwise "Pflegefachkraft" cards for a "nurse" search look like a mistake.
                      <p className="mb-3 text-sm text-muted-foreground">
                        Also searched ads in {result.localLanguage}: “{result.localQuery}”
                      </p>
                    )}
                    {scoringPending && !showingPreview && (
                      <p role="status" className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Ranking these against your resume…
                      </p>
                    )}
                    <MatchFilterBar filters={filters} onChange={setFilters} shown={filtered.length} total={visible.length} />
                    {filtered.length === 0 ? (
                      <div role="status" className="py-12 text-center text-sm text-muted-foreground max-w-md mx-auto">
                        <p className="font-medium text-foreground">No matches fit these filters.</p>
                        <p className="mt-1">
                          A filter only keeps jobs that say what it asks about, and many listings don't state pay or
                          whether they're remote.
                        </p>
                        <Button variant="outline" size="sm" className="mt-4" onClick={() => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort })}>
                          Clear filters
                        </Button>
                      </div>
                    ) : (
                      <MatchList matches={filtered} loading={isFetching && !showingPreview} onNotInterested={notInterested} />
                    )}
                  </>
                )}
              </>
            ) : (
              <Centered>Search again to refresh your matches.</Centered>
            )}
          </>
      </main>
    </div>
  );
};

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground py-16">{children}</div>
  );
}

/* ------------------------------- Upsell -------------------------------- */

/**
 * Says why these are only platform jobs.
 *
 * Shown above the results rather than instead of them: free users still get
 * real matches, and the button opens the plans.
 */
function WebScopeNotice({ reason }: { reason: "PREMIUM_REQUIRED" | "ALLOWANCE_EXHAUSTED" }) {
  const showUpgrade = useUpgradePrompt((s) => s.show);
  return (
    <div className="mb-5 flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="h-9 w-9 shrink-0 rounded-xl bg-coral/10 text-coral flex items-center justify-center">
        <Lock className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">Showing jobs posted on this platform</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {/* Only a Premium member reaches the daily cap (free has no web
              searches), so that case is told when they're back, never sold Premium. */}
          {reason === "ALLOWANCE_EXHAUSTED" ? (
            "You've used today's web searches. Jobs from across the web come back tomorrow."
          ) : (
            <>
              Matches from across the web are part of Premium.{" "}
              <button
                type="button"
                onClick={() =>
                  showUpgrade({ metric: "matcher.web", message: "Matches from across the web are part of Premium." })
                }
                className="font-medium text-coral hover:underline"
              >
                See Premium
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function NoProfile() {
  return (
    <div className="rounded-2xl border border-border bg-card p-8 text-center max-w-xl mx-auto">
      <div className="h-14 w-14 rounded-2xl bg-coral/10 text-coral flex items-center justify-center mx-auto mb-4">
        <UserPlus className="h-7 w-7" />
      </div>
      <h2 className="text-lg font-semibold text-foreground">Complete your profile first</h2>
      <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">
        We match jobs against your resume. Add your skills and experience to your profile, then come back.
      </p>
      <Button variant="coral" className="mt-6" asChild>
        <Link to="/jobseeker/profile">Go to my profile</Link>
      </Button>
    </div>
  );
}

/**
 * Says why there is nothing to show.
 *
 * This used to tell everyone to add more detail to their profile, including
 * when no source had been reached and when none had anything for the role.
 * A profile too thin to match on gets its own screen (NoProfile), so here the
 * honest answers are "we couldn't look" or "nothing open fits this search".
 */
function NoMatches({
  query,
  fromProfile,
  searched,
  unavailable,
}: {
  query: string;
  fromProfile: boolean;
  searched: string[];
  unavailable: string[];
}) {
  const couldNotLook = searched.length > 0 && unavailable.length === searched.length;
  return (
    <div role="status" className="py-16 text-center text-sm text-muted-foreground max-w-md mx-auto">
      {couldNotLook ? (
        <p>We couldn't reach our job sources just now. Try again in a few minutes.</p>
      ) : (
        <>
          <p className="font-medium text-foreground">
            No open roles match {fromProfile ? "your title, " : ""}“{query}” right now.
          </p>
          <p className="mt-1">
            {unavailable.length > 0
              ? "Some job sources didn't respond, so searching again later may find more."
              : `Try a broader role${fromProfile ? " in the search above" : ""}, like “Engineer” or “Designer”.`}
          </p>
        </>
      )}
    </div>
  );
}

/* ------------------------------- Matches ------------------------------- */

function MatchList({
  matches,
  loading,
  onNotInterested,
}: {
  matches: MatchedJob[];
  loading: boolean;
  onNotInterested: (m: MatchedJob) => void;
}) {
  const [assist, setAssist] = useState<{ job: MatchedJob; mode: "cover" | "tailor" } | null>(null);
  const [research, setResearch] = useState<MatchedJob | null>(null);
  const queryClient = useQueryClient();
  const showUpgrade = useUpgradePrompt((s) => s.show);
  const { data: entitlements } = useQuery({
    queryKey: ["entitlements"],
    queryFn: getMyEntitlements,
    staleTime: 60_000,
    retry: false,
  });

  /**
   * Opens a paid tool only when the plan covers it right now, and otherwise
   * explains why — before any request is made. The server still refuses on
   * its own; this is just so the answer comes before the loading spinner.
   */
  const gated = (metric: SeekerMetric, open: () => void) => () => {
    const refusal = refusalFor(entitlements, metric);
    if (refusal) showUpgrade(refusal);
    else open();
  };
  const locked = (metric: SeekerMetric) => refusalFor(entitlements, metric) !== null;

  const trackExternal = (m: MatchedJob) => {
    if (m.source === "platform" || !m.url) return;
    void createExternalApplication({
      sourceKey: `match:${m.id}`,
      title: m.title,
      company: m.company,
      url: m.url,
    }).then(() => {
      void queryClient.invalidateQueries({ queryKey: ["external-applications"] });
      toast.success("Saved to External tracker. Mark applied after you submit.");
    }).catch((error: Error) => toast.error(error.message));
  };

  const actionsFor = (m: MatchedJob): MatchActions => ({
    onCover: gated("assist.cover_letter", () => setAssist({ job: m, mode: "cover" })),
    onTailor: gated("assist.tailor", () => setAssist({ job: m, mode: "tailor" })),
    onResearch: gated("research.company", () => setResearch(m)),
    onNotInterested: () => onNotInterested(m),
    onTrack: () => trackExternal(m),
    locked: {
      cover: locked("assist.cover_letter"),
      tailor: locked("assist.tailor"),
      research: locked("research.company"),
    },
  });

  /**
   * The match shown in the job details drawer. On a wide screen the drawer
   * sits beside the list, which narrows to one column; narrower, it is a sheet.
   */
  const wide = useWideLayout();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openId ? matches.find((m) => m.id === openId) : undefined;
  const docked = wide && !!open;
  const cards = useRef(new Map<string, HTMLElement>());

  // A match that leaves the list (hidden, filtered out, or not in a new
  // search) closes the drawer, and doesn't reopen it should it come back.
  useEffect(() => {
    if (openId && !open) setOpenId(null);
  }, [openId, open]);

  const openMatch = (id: string) => {
    // Docking reflows two columns into one, which moves the card clicked.
    const reflows = wide && !openId;
    setOpenId(id);
    if (reflows) requestAnimationFrame(() => cards.current.get(id)?.scrollIntoView({ block: "nearest" }));
  };
  const closeDrawer = () => {
    const id = openId;
    setOpenId(null);
    // Back to the card it was opened from, wherever the wider list puts it.
    if (id) {
      requestAnimationFrame(() => cards.current.get(id)?.querySelector<HTMLElement>("[data-match-open]")?.focus());
    }
  };
  const openActions = open ? actionsFor(open) : undefined;

  return (
    <>
      <div className={docked ? "grid grid-cols-2 items-start gap-5" : undefined}>
        <div
          className={`grid grid-cols-1 gap-4 ${docked ? "" : "lg:grid-cols-2"} ${loading ? "opacity-60 pointer-events-none" : ""}`}
        >
          {matches.map((m) => (
            <MatchCard
              key={m.id}
              m={m}
              actions={actionsFor(m)}
              isOpen={m.id === openId}
              onOpen={() => openMatch(m.id)}
              cardRef={(el) => {
                if (el) cards.current.set(m.id, el);
                else cards.current.delete(m.id);
              }}
            />
          ))}
        </div>
        {docked && open && openActions && (
          <DockedMatchDrawer match={open} actions={openActions} onClose={closeDrawer} />
        )}
      </div>
      {!wide && <MatchDrawerSheet match={open} actionsFor={actionsFor} onClose={closeDrawer} />}

      <AssistDialog assist={assist} onClose={() => setAssist(null)} />
      <ResearchDialog job={research} onClose={() => setResearch(null)} />
    </>
  );
}

function MatchCard({
  m,
  actions,
  isOpen,
  onOpen,
  cardRef,
}: {
  m: MatchedJob;
  actions: MatchActions;
  /** Shown in the job details drawer now. */
  isOpen: boolean;
  onOpen: () => void;
  cardRef: (el: HTMLDivElement | null) => void;
}) {
  const { onCover, onTailor, onResearch, onNotInterested, onTrack, locked } = actions;
  const save = useMatchSave(m);
  const posted = postedAgo(m.postedAt);
  const details = [
    m.employmentType && EMPLOYMENT_LABELS[m.employmentType],
    m.workplace && WORKPLACE_LABELS[m.workplace],
  ].filter(Boolean);

  // The whole card opens the drawer. Its buttons and links do their own
  // thing, and selecting text to copy it is not a click.
  const openFromCard = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button, a") || window.getSelection()?.toString()) return;
    onOpen();
  };

  return (
    <div
      ref={cardRef}
      onClick={openFromCard}
      className={`cursor-pointer rounded-2xl border bg-card p-5 transition-all duration-200 hover:shadow-md ${
        isOpen ? "border-coral shadow-md ring-1 ring-coral/30" : "border-border"
      }`}
    >
      <div className="flex items-start gap-3">
        <CompanyLogo company={m.company} src={m.logoUrl} />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-semibold text-foreground">
                {/* The keyboard's way in to what the card's click does. */}
                <button
                  type="button"
                  data-match-open
                  onClick={onOpen}
                  aria-expanded={isOpen}
                  className="block w-full truncate rounded-sm text-left hover:text-coral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {m.title}
                </button>
              </h3>
              <p className="text-sm text-muted-foreground truncate">{m.company}</p>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              {m.scoringMode === "pending" ? (
                <MatchScorePending />
              ) : (
                <MatchScore score={m.matchScore} keyword={m.scoringMode === "heuristic"} />
              )}
              {m.scoringMode === "heuristic" && <span className="text-[10px] text-muted-foreground">Keyword match</span>}
              <SourceBadge source={m.source} publishedOn={m.publishedOn} />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {m.location && (
              <span className="flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {m.location}
              </span>
            )}
            {m.salary && (
              <span className="flex items-center gap-1">
                <Wallet className="h-3 w-3" /> {m.salary}
              </span>
            )}
            {details.length > 0 && <span>{details.join(" · ")}</span>}
            {posted && (
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" /> {posted}
              </span>
            )}
          </div>
          {m.reason && <p className="mt-2 text-xs text-muted-foreground leading-relaxed">{m.reason}</p>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-border">
        <Button size="sm" variant="outline" className="h-8" onClick={onCover}>
          {locked?.cover ? <Lock className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />} Cover letter
        </Button>
        <Button size="sm" variant="outline" className="h-8" onClick={onTailor}>
          {locked?.tailor ? <Lock className="h-3.5 w-3.5" /> : <Wand2 className="h-3.5 w-3.5" />} Tailor
        </Button>
        <Button size="sm" variant="outline" className="h-8" onClick={onResearch}>
          {locked?.research ? <Lock className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />} Research
        </Button>
        <div className="ml-auto flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={save.toggle}
            disabled={save.isPending}
            aria-pressed={save.isSaved}
            aria-label={save.isSaved ? `Saved: ${m.title}` : `Save ${m.title}`}
            title={save.isSaved ? "Saved" : "Save for later"}
          >
            {save.isSaved ? <BookmarkCheck className="h-4 w-4 text-coral" /> : <Bookmark className="h-4 w-4" />}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={onNotInterested}
            aria-label={`Not interested in ${m.title}`}
            title="Not interested"
          >
            <EyeOff className="h-4 w-4" />
          </Button>
          {m.url && (
            <a
              href={m.url}
              onClick={onTrack}
              target={m.url.startsWith("http") ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="ml-1 text-sm font-medium text-foreground hover:text-coral transition-colors"
            >
              {m.source === "platform" ? "View job →" : "Open & track →"}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Assist dialog -------------------------- */

function copyText(text: string) {
  navigator.clipboard?.writeText(text).then(
    () => toast.success("Copied to clipboard"),
    () => toast.error("Couldn't copy"),
  );
}

/** The server takes up to 8,000 characters of description (AssistDto); matches now carry the whole ad. */
const ASSIST_DESCRIPTION_MAX = 8000;

function jobContext(job: MatchedJob) {
  return {
    title: job.title,
    company: job.company,
    location: job.location,
    description: job.description?.slice(0, ASSIST_DESCRIPTION_MAX),
  };
}

function AssistDialog({
  assist,
  onClose,
}: {
  assist: { job: MatchedJob; mode: "cover" | "tailor" } | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const showUpgrade = useUpgradePrompt((s) => s.show);
  // The limit can be reached between loading the page and pressing the button;
  // a refusal then closes this dialog and explains, rather than showing an error.
  const handlers = {
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["entitlements"] }),
    onError: (error: Error) => {
      if (isEntitlementError(error)) {
        onClose();
        showUpgrade({ code: error.code, metric: error.metric, tier: error.tier, resetsAt: error.resetsAt, message: error.message });
      }
    },
  };
  const coverMut = useMutation({ mutationFn: (job: MatchedJob) => generateCoverLetter(jobContext(job)), ...handlers });
  const tailorMut = useMutation({ mutationFn: (job: MatchedJob) => tailorResume(jobContext(job)), ...handlers });

  const key = assist ? `${assist.mode}:${assist.job.id}` : "";
  const [ranKey, setRanKey] = useState("");
  if (assist && key !== ranKey) {
    setRanKey(key);
    coverMut.reset();
    tailorMut.reset();
    (assist.mode === "cover" ? coverMut : tailorMut).mutate(assist.job);
  }

  const isCover = assist?.mode === "cover";
  const mut = isCover ? coverMut : tailorMut;

  return (
    <Dialog open={!!assist} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isCover ? "Cover letter" : "Tailor your resume"}</DialogTitle>
          <DialogDescription>
            {assist?.job.title} · {assist?.job.company}
          </DialogDescription>
        </DialogHeader>

        {mut.isPending ? (
          <Centered>
            <Loader2 className="h-4 w-4 animate-spin" /> {isCover ? "Drafting…" : "Tailoring…"}
          </Centered>
        ) : mut.isError ? (
          <p className="text-sm text-destructive py-8 text-center">
            {(mut.error as Error)?.message || "Something went wrong."}
          </p>
        ) : isCover && coverMut.data ? (
          <div>
            <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-foreground whitespace-pre-wrap leading-relaxed">
              {coverMut.data.coverLetter}
            </div>
            <div className="mt-3 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => copyText(coverMut.data!.coverLetter)}>
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
          </div>
        ) : !isCover && tailorMut.data ? (
          <TailoringView data={tailorMut.data} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TailoringView({ data }: { data: import("@/lib/api/resumeMatcher").ResumeTailoring }) {
  return (
    <div className="space-y-5">
      {data.tailoredSummary && (
        <section>
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-xs font-semibold text-foreground">Rewritten summary</p>
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => copyText(data.tailoredSummary)}>
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed rounded-xl border border-border bg-muted/30 p-3">
            {data.tailoredSummary}
          </p>
        </section>
      )}
      {data.emphasizedSkills.length > 0 && (
        <section>
          <p className="text-xs font-semibold text-foreground mb-2">Emphasize these skills</p>
          <div className="flex flex-wrap gap-1.5">
            {data.emphasizedSkills.map((s) => (
              <span key={s} className="px-2.5 py-0.5 rounded-full bg-coral/10 text-coral text-xs font-medium">
                {s}
              </span>
            ))}
          </div>
        </section>
      )}
      {data.keywordsToAdd.length > 0 && (
        <section>
          <p className="text-xs font-semibold text-foreground mb-2">Keywords to add (if true to your experience)</p>
          <div className="flex flex-wrap gap-1.5">
            {data.keywordsToAdd.map((s) => (
              <span key={s} className="px-2.5 py-0.5 rounded-full bg-muted text-xs font-medium text-foreground">
                {s}
              </span>
            ))}
          </div>
        </section>
      )}
      {data.suggestions.length > 0 && <Section title="Suggested edits" items={data.suggestions} />}
    </div>
  );
}

/* ---------------------------- Research dialog -------------------------- */

function ResearchDialog({ job, onClose }: { job: MatchedJob | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const showUpgrade = useUpgradePrompt((s) => s.show);
  const mut = useMutation({
    mutationFn: (j: MatchedJob) => researchCompany(j.company, j.title),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["entitlements"] }),
    onError: (error: Error) => {
      if (isEntitlementError(error)) {
        onClose();
        showUpgrade({ code: error.code, metric: error.metric, tier: error.tier, resetsAt: error.resetsAt, message: error.message });
      }
    },
  });

  const key = job ? job.id : "";
  const [ranKey, setRanKey] = useState("");
  if (job && key !== ranKey) {
    setRanKey(key);
    mut.reset();
    mut.mutate(job);
  }

  const data = mut.data;

  return (
    <Dialog open={!!job} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-coral" /> {job?.company}
          </DialogTitle>
          <DialogDescription>Researched live from the web — verify anything important.</DialogDescription>
        </DialogHeader>

        {mut.isPending ? (
          <Centered>
            <Loader2 className="h-4 w-4 animate-spin" /> Researching the web…
          </Centered>
        ) : mut.isError ? (
          <p className="text-sm text-destructive py-8 text-center">
            {(mut.error as Error)?.message || "Something went wrong."}
          </p>
        ) : data && !data.configured ? (
          <p className="text-sm text-muted-foreground py-8 text-center">
            Company research isn't set up in this environment yet (needs a Firecrawl key).
          </p>
        ) : data && !data.profile ? (
          <p className="text-sm text-muted-foreground py-8 text-center">
            We couldn't find enough public information about this company.
          </p>
        ) : data?.profile ? (
          <CompanyProfileView profile={data.profile} sources={data.sources} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CompanyProfileView({
  profile,
  sources,
}: {
  profile: NonNullable<import("@/lib/api/resumeMatcher").CompanyResearchResult["profile"]>;
  sources: { title: string; url: string }[];
}) {
  const meta = [
    profile.industry && `Industry: ${profile.industry}`,
    profile.size && `Size: ${profile.size}`,
    profile.headquarters && `HQ: ${profile.headquarters}`,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-5">
      {profile.summary && <p className="text-sm text-foreground leading-relaxed">{profile.summary}</p>}
      {meta.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {meta.map((m) => (
            <span key={m} className="px-2.5 py-0.5 rounded-full bg-muted text-xs font-medium text-foreground">
              {m}
            </span>
          ))}
        </div>
      )}
      {profile.highlights.length > 0 && <Section title="Highlights" items={profile.highlights} />}
      {profile.culture.length > 0 && <Section title="Culture & reputation" items={profile.culture} />}
      {profile.interviewQuestions.length > 0 && (
        <Section title="Questions to ask them" items={profile.interviewQuestions} />
      )}
      {sources.length > 0 && (
        <section>
          <p className="text-xs font-semibold text-foreground mb-2">Sources</p>
          <ul className="space-y-1">
            {sources.map((s) => (
              <li key={s.url}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-coral transition-colors truncate max-w-full"
                >
                  <ExternalLink className="h-3 w-3 shrink-0" />
                  <span className="truncate">{s.title || s.url}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <section>
      <p className="text-xs font-semibold text-foreground mb-2">{title}</p>
      <ul className="space-y-1.5">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2 text-sm text-muted-foreground">
            <span className="text-coral">•</span>
            {s}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default ResumeMatcher;
