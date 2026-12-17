import type { QueryClient } from "@tanstack/react-query";
import type { MatchRunResult, MatchSearch } from "@/lib/api/resumeMatcher";

export const MATCH_FRESH_MS = 5 * 60_000;

export function searchKey(search?: MatchSearch): string[] {
  if (!search) return ["profile"];
  const place = search.location === undefined ? "profile" : `at:${search.location}`;
  return [search.query ?? "", place, search.countryCode ?? ""];
}

export const matchKey = (userId: string, search?: MatchSearch) =>
  ["resume-matcher", "run", userId, ...searchKey(search)] as const;

export const previewKey = (userId: string) => ["resume-matcher", "preview", userId] as const;

export function freshMatches(client: QueryClient, key: readonly string[]) {
  const state = client.getQueryState<MatchRunResult>(key);
  if (state?.status === "success" && !state.isInvalidated && Date.now() - state.dataUpdatedAt < MATCH_FRESH_MS) {
    return state.data;
  }
}

// No observer belongs to the listings page. Navigation must leave an in-flight
// preview running so the matcher can pick it up. React Query coalesces mounts.
export function prefetchDefaultMatches(client: QueryClient, userId: string, load: (signal: AbortSignal) => Promise<MatchRunResult>) {
  const key = matchKey(userId);
  if (freshMatches(client, key) || client.isFetching({ queryKey: key, exact: true })) return;
  return client.prefetchQuery({
    queryKey: previewKey(userId),
    queryFn: ({ signal }) => load(signal),
    staleTime: MATCH_FRESH_MS,
    gcTime: MATCH_FRESH_MS,
    retry: false,
  });
}
