import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, ExternalLink } from "lucide-react";
import { companyPageHref, listCompanies } from "@/lib/api/employerCompany";
import type { CompanyMatch } from "@/lib/api/employerOnboarding";

export default function CompanySuggestions({ name, matches }: { name: string; matches: CompanyMatch[] }) {
  const search = useQuery({
    queryKey: ["company-name-check", name],
    queryFn: () => listCompanies({ query: name, limit: 10 }),
    enabled: name.length >= 3,
    retry: false,
    staleTime: 60_000,
  });
  // The directory also searches industry and location. Only suggest names,
  // and leave eligible teams in the separate work-email section.
  const pages = search.data?.data.filter((company) =>
    company.companyName?.toLowerCase().includes(name.toLowerCase()) &&
    !matches.some((m) => m.profileId === company.id),
  ).slice(0, 3);
  if (!pages?.length || name.length < 3) return null;

  return (
    <div className="mt-3 rounded-xl border bg-muted/30 p-3 text-sm">
      <p className="font-medium">Is your company already on Coral?</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        If you recognize your page, ask a company admin for an invitation.
      </p>
      <ul className="mt-2 divide-y">
        {pages.map((page) => (
          <li key={page.id}>
            <Link to={companyPageHref(page)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 py-2 hover:text-link">
              {page.companyLogo ? (
                <img src={page.companyLogo} alt="" className="h-8 w-8 rounded-md bg-white object-contain" />
              ) : <Building2 className="mx-1 h-6 w-6 text-muted-foreground" aria-hidden="true" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{page.companyName}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[page.industry, page.headquarters].filter(Boolean).join(" · ")}
                </span>
              </span>
              <ExternalLink aria-label="Opens in a new tab" className="h-4 w-4" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
