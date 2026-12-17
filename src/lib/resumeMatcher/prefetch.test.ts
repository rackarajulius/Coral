import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { freshMatches, matchKey, MATCH_FRESH_MS, prefetchDefaultMatches, previewKey } from "./prefetch.ts";

const result = {
  hasProfile: true, query: "Engineer", matches: [], scope: "platform", webBlockedReason: null,
} as const;
const load = async () => ({ ...result, matches: [] });

test("Find Jobs coalesces simultaneous visits, without marking a partial preview as a full run", async () => {
  const client = new QueryClient();
  let calls = 0;
  const warm = () => prefetchDefaultMatches(client, "me", async () => {
    calls++;
    return { ...await load(), previewOnly: true };
  });
  try {
    await Promise.all([warm(), warm()]);
    await warm();
    assert.equal(calls, 1);
    assert.equal(freshMatches(client, previewKey("me"))?.previewOnly, true);
    assert.equal(freshMatches(client, matchKey("me")), undefined);
    assert.equal(freshMatches(client, previewKey("another")), undefined);
  } finally { client.clear(); }
});

test("fresh or in-flight profile searches skip the preview, custom searches do not", async () => {
  const client = new QueryClient();
  let calls = 0;
  const warm = () => prefetchDefaultMatches(client, "me", () => { calls++; return load(); });
  try {
    const pending = client.fetchQuery({ queryKey: matchKey("me"), queryFn: load });
    await warm();
    await pending;
    await warm();
    assert.equal(calls, 0);
    client.clear();
    client.setQueryData(matchKey("me", { query: "Nurse", location: "Paris" }), result);
    await warm();
    assert.equal(calls, 1);
    assert.notDeepEqual(matchKey("me"), matchKey("me", { location: "" }));
  } finally { client.clear(); }
});

test("expired, invalidated and failed previews never block a new search", async () => {
  const client = new QueryClient();
  const key = previewKey("me");
  try {
    client.setQueryData(key, result, { updatedAt: Date.now() - MATCH_FRESH_MS });
    assert.equal(freshMatches(client, key), undefined);
    await prefetchDefaultMatches(client, "me", load);
    assert.ok(freshMatches(client, key));
    await client.invalidateQueries({ queryKey: ["resume-matcher"], refetchType: "none" });
    assert.equal(freshMatches(client, key), undefined);
    await prefetchDefaultMatches(client, "me", async () => { throw new Error("offline"); });
    assert.equal(freshMatches(client, key), undefined);
    await prefetchDefaultMatches(client, "me", load);
    assert.ok(freshMatches(client, key));
  } finally { client.clear(); }
});
