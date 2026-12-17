import supabase from "@/lib/supabase";
import { fitImage, IMAGE_SIZES } from "@/lib/imageResize";
import type { EmployerCompany } from "./employerCompany";
import type { CompanyStepInput, PageAddressCheck } from "./employerOnboarding";

export const pageTypes = {
  COMPANY: "Company",
  SHOWCASE: "Showcase page",
  EDUCATIONAL: "Educational institution",
};
export type PageKind = keyof typeof pageTypes;
export interface ManagedPage {
  companyId: string;
  primary: boolean;
  kind: PageKind;
  deactivated: boolean;
  parentCompanyId: string | null;
  parentName: string | null;
  followerCount: number;
  profile: Pick<EmployerCompany, "id" | "slug" | "companyName" | "companyLogo" | "companyWebsite" |
    "companySize" | "companyType" | "companyDescription" | "industry" | "headquarters" | "tagline" | "visibility">;
}

const endpoint = (import.meta.env.VITE_API_URL || "http://localhost:3001/api/v1") + "/employers/pages";

async function request<T>(path = "", method = "GET", body?: object): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to manage pages.");
  const res = await fetch(endpoint + path, {
    method,
    headers: {
      Authorization: "Bearer " + session.access_token,
      ...(body && !(body instanceof FormData) && { "Content-Type": "application/json" }),
    },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result) throw new Error(result?.message || "Couldn't load this page. Please try again.");
  return result.data;
}

export const managedPagesQuery = (userId?: string) => ({
  queryKey: ["managed-pages", userId],
  queryFn: () => request<ManagedPage[]>(),
  enabled: !!userId,
  retry: false,
});

export function checkManagedAddress(slug: string, companyId?: string) {
  const params = new URLSearchParams({ slug });
  if (companyId) params.set("companyId", companyId);
  return request<PageAddressCheck>("/address?" + params);
}

export function saveManagedPage(
  details: CompanyStepInput & { tagline?: string; companyDescription?: string },
  kind: PageKind, parentCompanyId?: string, companyId?: string,
) {
  const data = { ...details, companyWebsite: details.companyWebsite || undefined };
  return companyId
    ? request<ManagedPage>("/" + companyId, "PATCH", data)
    : request<ManagedPage>("", "POST", { ...data, kind, parentCompanyId });
}

export async function uploadManagedLogo(companyId: string, file: File) {
  const form = new FormData();
  form.append("file", await fitImage(file, IMAGE_SIZES.avatar));
  return request<ManagedPage>("/" + companyId + "/logo", "POST", form);
}

export function setPageVisibility(companyId: string, visibility: "public" | "private") {
  return request<ManagedPage>("/" + companyId + "/visibility", "PATCH", { visibility });
}
