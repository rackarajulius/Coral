import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Building2, CheckCircle2, ChevronDown, Globe, ImagePlus, Loader2, Upload, UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { companyWebsite, logoProblem } from "@/lib/companyCreation";
import { pageGoals, type PageGoal } from "@/lib/pageGoals";
import { COMPANY_TYPES, companySizeOptions } from "@/lib/companyFacts";
import { checkManagedAddress, type PageKind } from "@/lib/api/managedPages";
import {
  checkPageAddress, getCompanyMatches, INDUSTRIES, toPageSlug,
  type CompanyMatch, type CompanyStepInput, type OnboardingState,
} from "@/lib/api/employerOnboarding";
import CompanyPagePreview from "./CompanyPagePreview";
import CompanySuggestions from "./CompanySuggestions";

export interface Submission {
  details: CompanyStepInput;
  goal?: PageGoal;
  firstRole?: string;
  companyDescription?: string;
  branding?: { logo?: File; tagline?: string };
}

interface Props {
  state: Pick<OnboardingState, "person" | "hasCompany" | "profile">;
  kind?: PageKind;
  goal?: PageGoal;
  managed?: boolean;
  companyId?: string;
  parentName?: string | null;
  busy: boolean;
  error?: string;
  onSave: (submission: Submission) => void;
}

function useDebounced(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 400);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

const fieldClass = "mt-1.5 h-11 rounded-lg border-input focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/15";
const problemClass = "mt-1.5 text-sm text-red-700 dark:text-red-400";

function Choice({ id, label, value, options, onChange, required = true }: {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}{required && " *"}</Label>
      <div className="relative">
        <select
          className={`${fieldClass} w-full appearance-none border bg-background pl-3 pr-8 text-sm outline-none ${value ? "" : "text-muted-foreground"}`}
          id={id} required={required} value={value} onChange={(e) => onChange(e.target.value)}
        >
          <option value="" disabled={required}>Select {label.toLowerCase()}</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute bottom-3.5 right-3 h-4 w-4 text-muted-foreground" />
      </div>
    </div>
  );
}

export default function CompanyDetailsForm({ state, busy, error, onSave, kind, goal, managed, companyId, parentName }: Props) {
  const { user } = useAuth();
  const creating = !state.hasCompany;
  const focus = goal && pageGoals[goal];
  const school = kind === "EDUCATIONAL";
  const showcase = kind === "SHOWCASE";
  const entity = school ? "Institution" : showcase ? "Showcase" : "Company";
  const initial = (key: string) => String(state.profile?.[key] ?? "");
  const [name, setName] = useState(creating && initial("companyName") === "New Company" ? "" : initial("companyName"));
  const [address, setAddress] = useState(initial("slug") || (creating ? toPageSlug(name) : ""));
  const [customAddress, setCustomAddress] = useState(!creating || !!initial("slug"));
  const [website, setWebsite] = useState(initial("companyWebsite"));
  const [hq, setHq] = useState(initial("headquarters"));
  const [industry, setIndustry] = useState(initial("industry") || (school ? "Education" : ""));
  const [size, setSize] = useState(initial("companySize"));
  const [type, setType] = useState(school ? "EDUCATIONAL" : initial("companyType"));
  const [description, setDescription] = useState(initial("companyDescription"));
  const [firstRole, setFirstRole] = useState("");
  const [tagline, setTagline] = useState(initial("tagline"));
  const [logo, setLogo] = useState<File>();
  const [logoUrl, setLogoUrl] = useState(initial("companyLogo"));
  const [logoError, setLogoError] = useState("");
  const [first, setFirst] = useState(state.person?.firstName || user?.firstName || "");
  const [last, setLast] = useState(state.person?.lastName || user?.lastName || "");
  const [editName, setEditName] = useState(!first.trim() || !last.trim());
  const [authorized, setAuthorized] = useState(false);
  const [joining, setJoining] = useState<CompanyMatch | null>(null);
  const [websiteTouched, setWebsiteTouched] = useState(false);
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    if (!logo) return;
    const url = URL.createObjectURL(logo);
    setLogoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  function chooseLogo(file?: File) {
    const problem = file && logoProblem(file);
    setLogoError(problem || "");
    setLogo(problem ? undefined : file);
    if (!file || problem) setLogoUrl(initial("companyLogo"));
  }

  const matchQuery = useQuery({
    queryKey: ["employer-onboarding-matches", user?.id],
    queryFn: getCompanyMatches,
    enabled: creating && !managed,
    retry: false,
  });
  const matches = managed ? [] : matchQuery.data?.matches ?? [];
  const search = useDebounced(name.trim());
  const slug = toPageSlug(address);
  const settledSlug = useDebounced(slug);
  const check = useQuery({
    queryKey: ["page-address", user?.id, managed ? companyId || "new" : "primary", settledSlug],
    queryFn: () => managed ? checkManagedAddress(settledSlug, companyId) : checkPageAddress(settledSlug),
    enabled: !!settledSlug && settledSlug === slug && !joining,
    staleTime: 30_000,
    retry: false,
  });
  const checked = check.data?.slug === slug ? check.data : undefined;
  const checking = !!slug && (settledSlug !== slug || check.isFetching);
  const addressError = checked?.available === false ? checked.reason || "Choose another address." : "";
  const url = companyWebsite(website);
  const websiteError = (websiteTouched || attempted) && url === null;
  const invalidName = attempted && name.trim().length < 2;
  const invalidPerson = creating && attempted && (!first.trim() || !last.trim());
  const industries = industry && !INDUSTRIES.includes(industry) ? [industry, ...INDUSTRIES] : INDUSTRIES;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || joining) return;
    setAttempted(true);
    const form = event.currentTarget;
    if (name.trim().length < 2 || addressError || url === null || (creating && (!first.trim() || !last.trim()))) {
      const id = name.trim().length < 2 ? "companyName" : addressError ? "pageSlug" : url === null ? "companyWebsite" : !first.trim() ? "firstName" : "lastName";
      form.querySelector<HTMLElement>(`#${id}`)?.focus();
      return;
    }
    if (!industry || (!showcase && (!size || (creating && !type))) || checking || (creating && !authorized)) return;
    onSave({
      details: {
        companyName: name.trim(),
        pageSlug: slug || undefined,
        companyWebsite: url,
        headquarters: hq.trim(),
        industry,
        companySize: showcase ? undefined : size,
        companyType: type || undefined,
        ...(creating && { firstName: first.trim(), lastName: last.trim(), authorizedRepresentative: authorized }),
      },
      branding: creating || managed ? { logo, tagline: tagline.trim() } : undefined,
      companyDescription: managed || creating ? description.trim() : undefined,
      goal,
      firstRole: goal === "hire" ? firstRole.trim() : undefined,
    });
  }

  const preview = (
    <CompanyPagePreview
      name={name} slug={slug} website={url || ""} industry={industry} size={size} type={type}
      headquarters={hq} logoUrl={logoUrl} tagline={tagline} parentName={parentName}
      goal={goal} description={description}
    />
  );

  return (
    <div className="mx-auto max-w-[1120px] px-4 pb-16 pt-5 sm:px-8">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
        {!creating ? entity + " details" : focus?.title || "Create a company page"}
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">
        {creating ? focus?.description || "Introduce your company on Coral." : "Update what visitors see on your page."}
        {showcase && <> This showcase belongs to <strong>{parentName}</strong>. Its admins can manage both pages.</>}
        {managed && creating && !showcase && " Jobs and applicants stay in your current hiring workspace."}
        {" "}Fields marked * are required.
      </p>

      {creating && matches.length > 0 && (
        <section className="mt-6 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
          <h2 className="font-semibold">Teams using @{matchQuery.data?.domain}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Already part of a team here? Ask to join its page. An owner or admin will review your request.
          </p>
          <div className="mt-3 space-y-2">
            {matches.map((match) => (
              <div key={match.profileId} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
                {match.companyLogo ? <img src={match.companyLogo} alt="" className="h-9 w-9 object-contain" /> : <Building2 className="h-6 w-6 text-muted-foreground" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{match.companyName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[match.industry, match.headquarters].filter(Boolean).join(" · ")}</span>
                </span>
                {joining?.profileId === match.profileId ? (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => setJoining(null)}>Cancel</Button>
                    <Button size="sm" disabled={busy} onClick={() => onSave({ details: {
                      companyName: match.companyName || "", joinCompanyId: match.companyId || match.profileId,
                    } })}>{busy ? "Sending…" : "Send request"}</Button>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setJoining(match)}>Ask to join</Button>
                )}
              </div>
            ))}
          </div>
          {joining && error && <p role="alert" className={problemClass}>{error}</p>}
          {joining && <button type="button" disabled={busy} className="mt-3 text-sm text-link hover:underline" onClick={() => setJoining(null)}>Return to page creation</button>}
        </section>
      )}

      {!joining && (
        <div className="mt-8 grid min-w-0 gap-10 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start xl:gap-14">
          <form onSubmit={submit} className="min-w-0">
            <fieldset disabled={busy} className="min-w-0 space-y-7 [&_input]:scroll-mt-24 [&_select]:scroll-mt-24">
              <section className="space-y-4">
                {creating && <h2 className="text-lg font-semibold">{entity} details</h2>}
                <div>
                  <Label htmlFor="companyName">{entity} name *</Label>
                  <Input
                    id="companyName" className={fieldClass} placeholder={school ? "e.g. Lakeside College" : showcase ? "e.g. Acme Labs" : "e.g. Acme Ltd"} autoComplete="organization"
                    required minLength={2} maxLength={200} value={name} aria-invalid={invalidName}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!customAddress) setAddress(toPageSlug(e.target.value));
                    }}
                  />
                  {invalidName && <p role="alert" className={problemClass}>Enter at least two characters.</p>}
                  {creating && search === name.trim() && <CompanySuggestions name={search} matches={matches} />}
                </div>
                <div>
                  <Label htmlFor="pageSlug">Page address</Label>
                  <div className="mt-1.5 flex h-11 items-center overflow-hidden rounded-lg border bg-background focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <span className="flex h-full shrink-0 items-center border-r bg-muted/50 px-2.5 text-sm text-muted-foreground">
                      <span className="hidden sm:inline">{window.location.host}</span>/company/
                    </span>
                    <input
                      id="pageSlug" className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none md:text-sm"
                      placeholder="acme-ltd" value={address} maxLength={100} aria-describedby="pageSlugHelp"
                      aria-invalid={!!addressError} autoCapitalize="none" spellCheck={false}
                      onChange={(e) => {
                        setCustomAddress(true);
                        setAddress(e.target.value);
                      }}
                      onBlur={() => setAddress(slug)}
                    />
                    {checking ? <Loader2 className="mr-3 h-4 w-4 animate-spin" /> : checked?.available && <CheckCircle2 className="mr-3 h-4 w-4 text-emerald-600" />}
                  </div>
                  <p id="pageSlugHelp" aria-live="polite" className={addressError ? problemClass : "mt-1.5 text-xs leading-5 text-muted-foreground"}>
                    {addressError || (checking ? "Checking availability…" : checked?.available ? "This address is available." :
                      check.isError && slug ? "We'll check this address when you save." :
                      !slug ? (creating ? "Leave blank to use an automatic address." : "Leave blank to keep the current address.") : "Use letters, numbers and hyphens.")}
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="companyWebsite">{focus?.website || "Website"}</Label>
                    <Input
                      id="companyWebsite" className={fieldClass} inputMode="url" placeholder="acme.com"
                      value={website} maxLength={300} onChange={(e) => setWebsite(e.target.value)}
                      onBlur={() => setWebsiteTouched(true)} aria-invalid={websiteError}
                    />
                    {websiteError && <p role="alert" className={problemClass}>Enter a website like acme.com.</p>}
                  </div>
                  <div>
                    <Label htmlFor="headquarters">Headquarters</Label>
                    <Input id="headquarters" className={fieldClass} placeholder="Kampala, Uganda" maxLength={200} value={hq} onChange={(e) => setHq(e.target.value)} />
                  </div>
                  <Choice id="industry" label={school ? "Field" : "Industry"} value={industry} onChange={setIndustry}
                    options={industries.map((i) => ({ value: i, label: i }))} />
                  {!showcase && <Choice id="companySize" label={school ? "Staff size" : "Company size"} value={size} onChange={setSize} options={companySizeOptions(size)} />}
                </div>
                {!school && !showcase && <Choice id="companyType" label="Organization type" required={creating || managed} value={type} onChange={setType}
                  options={kind === "COMPANY" ? COMPANY_TYPES.filter((o) => o.value !== "EDUCATIONAL") : COMPANY_TYPES} />}
                {(managed || creating) && <div>
                  <Label htmlFor="companyDescription">{focus?.about || "About"}</Label>
                  <textarea id="companyDescription" value={description} rows={4} maxLength={4000}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder={focus?.prompt || "Tell visitors what you do."}
                    className="mt-1.5 block w-full rounded-lg border bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary/30" />
                  <p className="mt-1.5 text-xs text-muted-foreground">Shown in the About section of your public page.</p>
                </div>}
                {goal === "hire" && creating && <div>
                  <Label htmlFor="firstRole">First role you’d like to fill</Label>
                  <Input id="firstRole" className={fieldClass} value={firstRole} maxLength={100} placeholder="e.g. Sales manager"
                    onChange={(e) => setFirstRole(e.target.value)} aria-describedby="firstRoleHelp" />
                  <p id="firstRoleHelp" className="mt-1.5 text-xs text-muted-foreground">Private. You can use this title to start a job draft after setup. No job will be posted.</p>
                </div>}
              </section>

              {(creating || managed) && (
                <section className="space-y-4 border-t pt-6">
                  <h2 className="text-lg font-semibold">Logo and tagline</h2>
                  <div className="flex items-center gap-4">
                    <div className="flex h-[76px] w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed bg-muted/30">
                      {logoUrl ? (
                        <img src={logoUrl} alt="Company logo preview" className="h-full w-full object-contain p-1"
                          onError={() => {
                            if (logo) {
                              chooseLogo();
                              setLogoError("This image couldn't be opened. Choose another file.");
                            }
                          }}
                        />
                      ) : <ImagePlus className="h-6 w-6 text-muted-foreground" aria-hidden="true" />}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-muted focus-within:ring-2 focus-within:ring-primary">
                          <Upload className="h-4 w-4" aria-hidden="true" />
                          {logoUrl ? "Change logo" : "Upload logo"}
                          <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" aria-describedby="logoHelp"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) chooseLogo(file);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {logo && <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => chooseLogo()}>Remove</button>}
                      </div>
                      <p id="logoHelp" className="mt-2 text-xs leading-5 text-muted-foreground">Square PNG, JPG or WebP under 5 MB.</p>
                      {logoError && <p role="alert" className={problemClass}>{logoError}</p>}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-baseline justify-between">
                      <Label htmlFor="tagline">Tagline</Label>
                      <span className="text-xs tabular-nums text-muted-foreground">{tagline.length}/140</span>
                    </div>
                    <Input id="tagline" className={fieldClass} placeholder={focus?.tagline || "Describe your work in a few words"} maxLength={140} value={tagline} onChange={(e) => setTagline(e.target.value)} />
                  </div>
                </section>
              )}
              <div className="lg:hidden">{preview}</div>
              {creating && (
                <section className="space-y-4 border-t pt-6">
                  {editName ? (
                    <div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <Label htmlFor="firstName">Your first name *</Label>
                          <Input id="firstName" className={fieldClass} autoComplete="given-name" required maxLength={100} value={first} onChange={(e) => setFirst(e.target.value)} />
                        </div>
                        <div>
                          <Label htmlFor="lastName">Your last name *</Label>
                          <Input id="lastName" className={fieldClass} autoComplete="family-name" required maxLength={100} value={last} onChange={(e) => setLast(e.target.value)} />
                        </div>
                      </div>
                      {invalidPerson && <p role="alert" className={problemClass}>Enter your first and last name.</p>}
                      <p className="mt-2 text-xs text-muted-foreground">This name is saved to your Coral account and shown to your team.</p>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm">
                      <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 break-words">Creating as <strong>{first} {last}</strong></span>
                      <button type="button" onClick={() => setEditName(true)} className="ml-auto shrink-0 text-link hover:underline">Edit name</button>
                    </div>
                  )}
                  <label className="flex cursor-pointer items-start gap-3 text-sm leading-6">
                    <Checkbox id="authorized" className="mt-1 scroll-mt-24" required checked={authorized} onCheckedChange={(v) => setAuthorized(v === true)} />
                    <span className="min-w-0 break-words">I’m authorized to create and manage this page for {name.trim() || "this organization"}.&nbsp;*</span>
                  </label>
                </section>
              )}
              <div className="space-y-3">
                {error && <p role="alert" className={problemClass}>{error}</p>}
                {creating && (
                  <p className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Globe className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    Your page will be public as soon as you select Create page.
                  </p>
                )}
                <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={busy || checking || (creating && !authorized)}>
                  {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
                  {creating ? (busy ? "Creating page…" : "Create page") : busy ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </fieldset>
          </form>
          <aside className="sticky top-24 hidden min-w-0 lg:block">{preview}</aside>
        </div>
      )}
    </div>
  );
}
