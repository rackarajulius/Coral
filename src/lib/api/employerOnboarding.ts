import supabase from "@/lib/supabase";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3001/api/v1";

async function authHeaders(): Promise<HeadersInit> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return {
    "Content-Type": "application/json",
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  };
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}/employers/${path}`, {
    ...init,
    headers: await authHeaders(),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { message?: string }).message || "Request failed");
  }
  return (await res.json()).data as T;
}

export interface OnboardingState {
  status: string;
  needsOnboarding: boolean;
  steps: { company: boolean; publicFace: boolean; verification: boolean };
  /**
   * Which step to resume on, or "done" when nothing is outstanding. Derived
   * server-side from the profile, so it's the same on every device.
   */
  next: "company" | "publicFace" | "done";
  /** Null for free-mail addresses; they can't identify a company. */
  workDomain: string | null;
  profile: Record<string, unknown> | null;
  /** The person setting up, so the company step can show what it knows. */
  person?: { firstName: string | null; lastName: string | null };
  /**
   * Whether they already act for a company. Without a seat the company step
   * creates one, and asks for their name and their word that they may
   * represent it.
   */
  hasCompany?: boolean;
  /**
   * Whether this person may change the company's details and public face:
   * an owner or admin, or someone about to create a company. Other seats see
   * their company's setup without being offered edits that would be refused.
   */
  canEditCompany?: boolean;
}

/** A company the signed-in employer may already belong to. */
export interface CompanyMatch {
  profileId: string;
  companyId: string | null;
  companyName: string | null;
  companyLogo: string | null;
  website: string | null;
  industry: string | null;
  headquarters: string | null;
  /** The domain this matched on — never proof of employment. */
  matchedOn: string;
}

export interface CompanyStepInput {
  companyName: string;
  companyWebsite?: string;
  companySize?: string;
  /** Organization type, a key from lib/companyFacts. Required when creating a page. */
  companyType?: string;
  industry?: string;
  headquarters?: string;
  isRecruiter?: boolean;
  isHiringManager?: boolean;
  isAdmin?: boolean;
  joinCompanyId?: string;
  firstName?: string;
  lastName?: string;
  /** "I'm an authorized representative of this organization." Needed to create a page. */
  authorizedRepresentative?: boolean;
  /** The page's address, /company/<pageSlug>. Made from the name when left out. */
  pageSlug?: string;
}

/** Whether a page address can be used, as the server would save it. */
export interface PageAddressCheck {
  slug: string;
  available: boolean;
  reason: string | null;
}

export const checkPageAddress = (slug: string) =>
  req<PageAddressCheck>(`me/onboarding/page-address?slug=${encodeURIComponent(slug)}`);

/** The address as the server will store it — the same rules as company/page-slug.ts. */
export function toPageSlug(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "");
}

export const getOnboardingState = () => req<OnboardingState>("me/onboarding");

export const getCompanyMatches = () =>
  req<{ domain: string | null; matches: CompanyMatch[] }>("me/onboarding/matches");

/**
 * `joinPending` is true when the employer asked to join an existing company.
 * Nothing is granted at that point — an owner or admin has to approve, because
 * a shared email domain is a hint about where someone works, not proof.
 */
export const saveCompanyStep = (input: CompanyStepInput) =>
  req<OnboardingState & { joinPending?: boolean }>("me/onboarding/company", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const completeOnboarding = () =>
  req<OnboardingState>("me/onboarding/complete", { method: "POST" });

/** LinkedIn's size bands — the shared list in lib/companyFacts. */
export { COMPANY_SIZES } from "@/lib/companyFacts";

export const INDUSTRIES = [
  "Agriculture",
  "Banking",
  "Business consulting",
  "Construction",
  "Design",
  "E-commerce",
  "Education",
  "Energy",
  "Engineering",
  "Entertainment",
  "Finance",
  "Food and beverages",
  "Government",
  "Healthcare",
  "Hospitality",
  "Human resources",
  "Insurance",
  "Legal",
  "Logistics",
  "Manufacturing",
  "Marketing",
  "Media",
  "Mining",
  "Non-profit",
  "Real estate",
  "Retail",
  "Technology",
  "Telecommunications",
  "Tourism",
  "Transportation",
  "Other",
];

/* ------------------------------ verification ------------------------------ */

export interface VerificationState {
  level: "unverified" | "domain_verified" | "verified";
  /** Whether posting jobs and contacting candidates is permitted. */
  canReachCandidates: boolean;
  workDomain: string | null;
  companyWebsite: string | null;
  /** True when the instant domain check would succeed right now. */
  canAutoVerify: boolean;
  /**
   * Whether this person may verify the company: an owner or admin, or
   * someone with no company. Verification is the company's, so a recruiter
   * at a verified company is cleared and one at an unverified company waits.
   */
  canManage?: boolean;
  /** Free-mail addresses can't domain-verify; they need manual review. */
  needsDocuments: boolean;
  /** What to do next; null once verified. */
  reason: string | null;
}

export const getVerification = () => req<VerificationState>("me/verification");

export const verifyByDomain = () =>
  req<VerificationState>("me/verification/domain", { method: "POST" });

/**
 * Company document verification — the route for anyone whose email domain
 * can't be matched automatically.
 *
 * Two calls because the file and the request are separate endpoints: upload
 * first, then submit the request referencing the stored path.
 */
export async function uploadVerificationDocument(file: File): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE_URL}/verifications/document`, {
    method: "POST",
    headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { message?: string }).message || "Couldn't upload that file");
  }
  return (await res.json()).data.documentUrl as string;
}

export async function requestCompanyVerification(input: {
  documentUrl: string;
  note?: string;
}): Promise<{ id: string; status: string }> {
  const res = await fetch(`${API_BASE_URL}/verifications`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ type: "COMPANY", ...input }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { message?: string }).message || "Couldn't submit for review");
  }
  return (await res.json()).data;
}
