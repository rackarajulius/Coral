import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import VerificationCard from "@/components/employer-dashboard/VerificationCard";
import PublicFaceStep from "@/components/employer-dashboard/PublicFaceStep";
import CompanyDetailsForm, { type Submission } from "@/components/employer-dashboard/CompanyDetailsForm";
import CompanyCreated, { type PublishedPage } from "@/components/employer-dashboard/CompanyCreated";
import PageTypePicker from "@/components/employer-dashboard/PageTypePicker";
import { finishPage, type PageTasks } from "@/lib/companyCreation";
import { rememberGoal } from "@/lib/pageGoals";
import { updateMyCompany, uploadCompanyLogo } from "@/lib/api/employerCompany";
import { completeOnboarding, getOnboardingState, saveCompanyStep } from "@/lib/api/employerOnboarding";

export default function EmployerOnboarding({ choosePageType = false }: { choosePageType?: boolean }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const requested = params.get("step");
  const { user, refreshUser } = useAuth();
  const client = useQueryClient();
  const [published, setPublished] = useState<PublishedPage | null>(null);
  const [requestedCompany, setRequestedCompany] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const state = useQuery({
    queryKey: ["employer-onboarding", user?.id],
    queryFn: getOnboardingState,
    retry: false,
    refetchOnWindowFocus: false,
    enabled: !published,
  });

  const invalidate = () => {
    for (const key of ["employer-onboarding", "employer-brand-score", "employer-verification", "managed-pages"]) {
      void client.invalidateQueries({ queryKey: [key], refetchType: "none" });
    }
  };

  // Creating the company is the only publish request. The other endpoints
  // need the new owner's membership, and can be retried independently.
  const finalize = useMutation({
    mutationFn: async (tasks: PageTasks) => {
      const remaining = await finishPage(tasks, {
        upload: uploadCompanyLogo,
        update: updateMyCompany,
        finish: async () => {
          await completeOnboarding();
          const fresh = await refreshUser();
          if (!fresh?.company) throw new Error("Company membership is still syncing.");
        },
      });
      invalidate();
      return remaining;
    },
    onSuccess: (remaining) => setPublished((page) => page && { ...page, remaining }),
  });

  const save = useMutation({
    mutationFn: ({ details }: Submission) => saveCompanyStep(details),
    onSuccess: (result, { details, branding, goal, firstRole, companyDescription }) => {
      if (result.joinPending) {
        setRequestedCompany(details.companyName);
        return;
      }
      if (branding) {
        client.setQueryData(["employer-onboarding", user?.id], result);
        const slug = result.profile?.slug;
        const companyId = result.profile?.companyId;
        if (typeof companyId === "string") rememberGoal(user?.id, companyId, goal);
        const remaining = { ...branding, companyDescription, finish: true };
        setPublished({
          name: details.companyName,
          goal, firstRole, website: details.companyWebsite,
          href: typeof slug === "string" && slug ? `/company/${slug}` : null,
          remaining,
        });
        finalize.mutate(remaining);
        return;
      }
      invalidate();
      if (result.needsOnboarding) {
        client.setQueryData(["employer-onboarding", user?.id], result);
        setShowProfile(true);
      } else {
        toast.success("Company details saved");
        navigate("/employers/dashboard");
      }
    },
  });

  // Keep the existing dashboard setup links for editing, verification and
  // companies that had already started onboarding before this form.
  const finish = useMutation({
    mutationFn: completeOnboarding,
    onSuccess: async () => {
      invalidate();
      await refreshUser();
      navigate("/employers/dashboard", { replace: true });
    },
    onError: (error) => toast.error(error.message || "Couldn't finish setup"),
  });

  if (published) {
    return (
      <CompanyCreated
        page={published}
        busy={finalize.isPending}
        onRetry={() => finalize.mutate(published.remaining)}
      />
    );
  }

  if (requestedCompany) {
    return (
      <div className="mx-auto max-w-lg space-y-4 px-5 py-16 text-center" role="status">
        <Building2 className="mx-auto h-8 w-8 text-coral" aria-hidden="true" />
        <h1 className="text-2xl font-semibold">Request sent</h1>
        <p className="text-sm text-muted-foreground">
          An owner or admin at {requestedCompany} needs to approve your request before you can access the team.
        </p>
        <Button asChild><Link to="/companies">Back to companies</Link></Button>
        <button type="button" onClick={() => setRequestedCompany("")} className="block w-full text-sm text-link hover:underline">
          Set up a different company
        </button>
      </div>
    );
  }

  if (state.isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }
  if (!state.data) {
    return (
      <div className="mx-auto max-w-lg space-y-4 px-5 py-16 text-center" role="alert">
        <p>We couldn't load your company details. Check your connection and try again.</p>
        <Button onClick={() => state.refetch()} disabled={state.isFetching}>Try again</Button>
      </div>
    );
  }
  const { hasCompany, next, needsOnboarding, canEditCompany, profile } = state.data;
  if (choosePageType && (!hasCompany || (!needsOnboarding && !requested))) {
    return <PageTypePicker key={user?.id} state={state.data} busy={save.isPending}
      error={save.error?.message} onSave={(input) => save.mutate(input)} />;
  }
  if (hasCompany && !needsOnboarding && !requested && next === "done") {
    return <Navigate to="/employers/dashboard" replace />;
  }
  if (hasCompany && requested === "verify") {
    return (
      <div className="mx-auto max-w-2xl space-y-6 p-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Verify your company</h1>
        <VerificationCard />
        <Button variant="ghost" asChild><Link to="/employers/dashboard">Back to dashboard</Link></Button>
      </div>
    );
  }
  if (canEditCompany === false) {
    return (
      <div className="mx-auto max-w-lg space-y-4 px-5 py-16 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Your company's page</h1>
        <p className="text-sm text-muted-foreground">
          Ask an owner or admin at {String(profile?.companyName || "your company")} to edit this page.
        </p>
        <Button variant="outline" asChild><Link to="/employers/dashboard">Back to dashboard</Link></Button>
      </div>
    );
  }
  if (hasCompany && (showProfile || requested === "publicFace" || (!requested && next === "publicFace"))) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 p-6 py-10">
        <PublicFaceStep initial={profile} onDone={() => finish.mutate()} onSkip={() => finish.mutate()} />
        {needsOnboarding && <VerificationCard />}
      </div>
    );
  }
  return (
    <CompanyDetailsForm
      key={user?.id}
      state={state.data}
      busy={save.isPending}
      error={save.error?.message}
      onSave={(input) => save.mutate(input)}
    />
  );
}
