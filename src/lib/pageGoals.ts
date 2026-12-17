import type { PageKind } from "./api/managedPages";

export const pageGoals = {
  hire: {
    kind: "COMPANY",
    label: "Hire talent",
    audience: "candidates",
    dashboard: "Manage open roles, review applications and keep candidates informed.",
    summary: "Introduce your team and prepare your first job.",
    title: "Give candidates a reason to apply",
    description: "Tell people who they’ll work with. You can prepare a job after you publish your page.",
    website: "Careers or company website",
    about: "What can candidates expect?",
    prompt: "Describe your team, how you work and what your interview process looks like.",
    tagline: "What makes your team a great place to work?",
    next: "Get ready to hire",
    tip: "Verify your company before posting. Include the pay range and interview steps in your first role.",
  },
  brand: {
    kind: "COMPANY",
    label: "Build my employer brand",
    audience: "future teammates",
    dashboard: "Share a team story or update what people see about your workplace.",
    summary: "Show people your mission, culture and benefits.",
    title: "Show what it’s like to work here",
    description: "Start with the people and values that make your workplace different.",
    website: "Company website",
    about: "Life at your company",
    prompt: "Give an example of a team tradition, a benefit people use or a value you put into practice.",
    tagline: "Sum up your workplace in one line",
    next: "Tell your team’s story",
    tip: "Add a photo from a working day, describe your benefits and let candidates hear from the team.",
  },
  services: {
    kind: "COMPANY",
    label: "Promote my services",
    audience: "clients",
    dashboard: "Keep your portfolio up to date and share recent work with potential clients.",
    summary: "Explain what you offer and link to your work.",
    title: "Help clients discover your services",
    description: "Make it easy to see who you help, what you deliver and how to get in touch.",
    website: "Portfolio or booking website",
    about: "Services you offer",
    prompt: "List your main services, the clients you work with and how they can request a quote.",
    tagline: "What result do you deliver for clients?",
    next: "Reach your next client",
    tip: "Check that your portfolio or booking link works, then share this page with prospective clients.",
  },
  education: {
    kind: "EDUCATIONAL",
    label: "Represent an educational institution",
    audience: "students and staff",
    dashboard: "Keep your programs current and share campus news with students and staff.",
    summary: "Introduce a school, university or training institute.",
    title: "Introduce your institution",
    description: "Help students and staff discover your campus and the programs you offer.",
    website: "Institution or admissions website",
    about: "Programs and learning opportunities",
    prompt: "Describe your courses, who can enroll and where students can learn more.",
    tagline: "What do students come here to learn?",
    next: "Help students find their program",
    tip: "Check your admissions link and add the programs, locations and entry requirements students ask about.",
  },
  showcase: {
    kind: "SHOWCASE",
    label: "Showcase a product or division",
    audience: "followers",
    dashboard: "Share your showcase and keep its product information current.",
    summary: "Give a product, program or division its own audience.",
    title: "Give your work its own page",
    description: "Introduce this part of your organization to its own followers.",
    website: "Product or division website",
    about: "About this product or division",
    prompt: "Explain who it serves, what it does and how it fits into your organization.",
    tagline: "What makes this product or division different?",
    next: "Introduce your showcase",
    tip: "Check the link to your parent organization, then share the showcase with its audience.",
  },
} as const;

export type PageGoal = keyof typeof pageGoals;
export const goalKeys = Object.keys(pageGoals) as PageGoal[];

export function goalFromRoute(goal: string | null, legacyType: string | null): PageGoal | undefined {
  if (goal !== null) return goalKeys.find((key) => key === goal);
  if (legacyType === "COMPANY") return "brand";
  if (legacyType === "EDUCATIONAL") return "education";
  if (legacyType === "SHOWCASE") return "showcase";
}

export function destinationFor(goal: PageGoal, existing: boolean) {
  if (goal === "hire" && existing) return "workspace";
  if (goal === "showcase") return "parent";
  return existing ? "additional" : "first";
}

// This preference only changes the guidance shown to the creator. Never use
// it for permissions, the public page type or deciding which company to edit.
function preferenceKey(userId: string, companyId: string) {
  return "coral:page-goal:" + userId + ":" + companyId;
}

export function rememberGoal(userId?: string, companyId?: string, goal?: PageGoal) {
  if (!userId || !companyId || !goal) return;
  try {
    window.localStorage.setItem(preferenceKey(userId, companyId), goal);
  } catch {
    // Private browsing must not turn a successful publication into a failure.
  }
}

export function savedGoal(userId: string | undefined, companyId: string | undefined, kind: PageKind, primary: boolean): PageGoal | undefined {
  if (kind === "SHOWCASE") return "showcase";
  if (kind === "EDUCATIONAL") return "education";
  if (!userId || !companyId) return;
  try {
    const goal = goalFromRoute(window.localStorage.getItem(preferenceKey(userId, companyId)), null);
    if (goal && pageGoals[goal].kind === kind && (primary || goal !== "hire")) return goal;
  } catch {
    return;
  }
}
