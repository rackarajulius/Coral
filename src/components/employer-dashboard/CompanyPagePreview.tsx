import { Building2, Eye, Globe, Landmark, MapPin, Plus, Users } from "lucide-react";
import cover from "@/assets/cover-preview.jpg";
import { companySizeLabel, companyTypeLabel } from "@/lib/companyFacts";
import { pageGoals, type PageGoal } from "@/lib/pageGoals";

interface PreviewProps {
  name: string;
  slug?: string;
  industry?: string;
  size?: string;
  type?: string;
  headquarters?: string;
  website?: string;
  logoUrl?: string | null;
  tagline?: string | null;
  parentName?: string | null;
  description?: string;
  goal?: PageGoal;
}

export default function CompanyPagePreview({
  name, slug, industry, size, type, headquarters, website, logoUrl, tagline, parentName, goal, description,
}: PreviewProps) {
  const focus = goal && pageGoals[goal];
  const facts = [
    { icon: Building2, label: industry },
    { icon: Users, label: companySizeLabel(size) },
    { icon: Landmark, label: companyTypeLabel(type) },
    { icon: MapPin, label: headquarters?.trim() },
    { icon: Globe, label: website?.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "") },
  ];
  return (
    <section aria-label="Page preview" className="min-w-0">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Eye className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        {focus ? "Preview for " + focus.audience : "Page preview"}
      </h2>
      <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
        <img src={cover} alt="" className="h-28 w-full object-cover sm:h-32" />
        <div className="px-5 pb-5">
          <div className="flex items-end justify-between">
            <div className="relative -mt-10 flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border bg-card shadow-sm">
              {logoUrl ? (
                <img src={logoUrl} alt="" className="h-full w-full object-contain p-1.5" />
              ) : name.trim() ? (
                <span className="gradient-text text-2xl font-bold">{name.trim().slice(0, 2).toUpperCase()}</span>
              ) : (
                <Building2 className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              )}
            </div>
            <span aria-hidden="true" className="mt-3 inline-flex items-center gap-1 rounded-full bg-coral px-4 py-1.5 text-sm font-medium text-white">
              <Plus className="h-4 w-4" /> Follow
            </span>
          </div>
          <p className="mt-4 break-words text-xl font-bold tracking-tight">
            {name.trim() || (goal === "education" ? "Your institution" : goal === "showcase" ? "Your product or division" : "Your company")}
          </p>
          <p className="mt-1 break-words text-sm leading-5 text-muted-foreground">
            {tagline?.trim() || focus?.tagline || "Your tagline"}
          </p>
          {parentName && <p className="mt-2 truncate text-sm text-link">A showcase of {parentName}</p>}
          {facts.some((f) => f.label) && (
            <ul className="mt-4 space-y-2 border-t pt-4 text-sm text-muted-foreground">
              {facts.map(({ icon: Icon, label }, i) => label && (
                <li key={i} className="flex min-w-0 items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 truncate">
                    {Icon === Globe && focus && <span className="block text-xs font-medium">{focus.website}</span>}
                    {label}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {description?.trim() && (
            <div className="mt-4 border-t pt-3 text-sm">
              <p className="font-semibold">About</p>
              <p className="mt-1 line-clamp-4 whitespace-pre-line break-words leading-5 text-muted-foreground">{description.trim()}</p>
            </div>
          )}
        </div>
        {slug && (
          <p className="break-all border-t bg-muted/40 px-5 py-3 text-xs text-muted-foreground">
            {window.location.host}/company/{slug}
          </p>
        )}
      </div>
    </section>
  );
}
