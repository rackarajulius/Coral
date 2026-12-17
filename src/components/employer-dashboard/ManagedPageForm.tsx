import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { rememberGoal, savedGoal, type PageGoal } from "@/lib/pageGoals";
import { saveManagedPage, uploadManagedLogo, type ManagedPage, type PageKind } from "@/lib/api/managedPages";
import CompanyDetailsForm, { type Submission } from "./CompanyDetailsForm";

interface Props {
  kind: PageKind;
  goal?: PageGoal;
  parent?: ManagedPage;
  page?: ManagedPage;
}

export default function ManagedPageForm({ kind, parent, page, goal }: Props) {
  const { user } = useAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [pendingLogo, setPendingLogo] = useState<{ saved: ManagedPage; file: File }>();

  function done(saved: ManagedPage) {
    void client.invalidateQueries({ queryKey: ["managed-pages", user?.id] });
    toast.success(page ? "Page updated" : "Page created");
    navigate("/companies/manage/" + saved.companyId, { replace: true });
  }

  // Publication and the upload are separate requests. Retrying a failed
  // upload must never repeat the insert or write to the hiring page.
  const upload = useMutation({
    mutationFn: ({ saved, file }: { saved: ManagedPage; file: File }) => uploadManagedLogo(saved.companyId, file),
    onSuccess: done,
    onError: (_, input) => setPendingLogo(input),
  });
  const save = useMutation({
    mutationFn: ({ details, branding, companyDescription }: Submission) => saveManagedPage(
      { ...details, tagline: branding?.tagline, companyDescription }, kind, parent?.companyId, page?.companyId,
    ),
    onSuccess: (saved, { branding }) => {
      if (!page) rememberGoal(user?.id, saved.companyId, goal);
      if (branding?.logo) upload.mutate({ saved, file: branding.logo });
      else done(saved);
    },
  });

  if (pendingLogo) return (
    <div role="alert" className="mx-auto max-w-lg space-y-4 px-5 py-14 text-center">
      <h1 className="text-xl font-semibold">{pendingLogo.saved.profile.companyName} was saved</h1>
      <p>The logo didn’t upload. You can try again or add it later.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button disabled={upload.isPending} onClick={() => upload.mutate(pendingLogo)}>Retry logo</Button>
        <Button variant="outline" disabled={upload.isPending} onClick={() => done(pendingLogo.saved)}>Manage page</Button>
      </div>
    </div>
  );

  return (
    <>
      {page && <div className="mx-auto max-w-[1120px] px-4 pt-6 sm:px-8">
        <Link className="text-sm text-link hover:underline" to={"/companies/manage/" + page.companyId}>Back to {page.profile.companyName}</Link>
      </div>}
      <CompanyDetailsForm
        managed kind={kind} companyId={page?.companyId} parentName={page?.parentName || parent?.profile.companyName}
        goal={goal ?? savedGoal(user?.id, page?.companyId, kind, false)}
        state={{ hasCompany: !!page, profile: page?.profile ?? null }}
        busy={save.isPending || upload.isPending || save.isSuccess} error={save.error?.message}
        onSave={(input) => save.mutate(input)}
      />
    </>
  );
}
