import assert from "node:assert/strict";
import test from "node:test";
import { companyWebsite, finishPage, logoProblem } from "./companyCreation.ts";
import { destinationFor, goalFromRoute, goalKeys, pageGoals, rememberGoal, savedGoal } from "./pageGoals.ts";

test("goals preserve the public page types and the single hiring workspace", () => {
  assert.deepEqual(goalKeys.map((key) => pageGoals[key].kind),
    ["COMPANY", "COMPANY", "COMPANY", "EDUCATIONAL", "SHOWCASE"]);
  assert.equal(destinationFor("hire", false), "first");
  assert.equal(destinationFor("hire", true), "workspace");
  for (const goal of ["services", "brand", "education"] as const) {
    assert.equal(destinationFor(goal, false), "first");
    assert.equal(destinationFor(goal, true), "additional");
  }
  assert.equal(destinationFor("showcase", true), "parent");
  assert.equal(destinationFor("showcase", false), "parent");
});

test("old links open the intended setup and unknown goals show the chooser", () => {
  assert.equal(goalFromRoute(null, "COMPANY"), "brand");
  assert.equal(goalFromRoute(null, "EDUCATIONAL"), "education");
  assert.equal(goalFromRoute(null, "SHOWCASE"), "showcase");
  assert.equal(goalFromRoute("services", "SHOWCASE"), "services");
  assert.equal(goalFromRoute("constructor", null), undefined);
  assert.equal(goalFromRoute(null, null), undefined);
});

test("goal guidance stays with its account and company and tolerates unavailable storage", () => {
  const storage = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
      setItem: (k: string, v: string) => storage.set(k, v),
      getItem: (k: string) => storage.get(k) ?? null,
    } } });
    rememberGoal("person", "one", "hire");
    rememberGoal("person", "two", "services");
    assert.equal(savedGoal("person", "one", "COMPANY", true), "hire");
    assert.equal(savedGoal("person", "one", "COMPANY", false), undefined);
    assert.equal(savedGoal("person", "two", "COMPANY", false), "services");
    assert.equal(savedGoal("other", "two", "COMPANY", false), undefined);
    assert.equal(savedGoal("person", "two", "SHOWCASE", false), "showcase");
    assert.equal(savedGoal("person", "two", "EDUCATIONAL", true), "education");
    Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    assert.doesNotThrow(() => rememberGoal("person", "one", "hire"));
    assert.equal(savedGoal("person", "one", "COMPANY", true), undefined);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("a failed About update retries the public fields without repeating a successful logo or setup", async () => {
  const fields = { companyDescription: "Our programs", tagline: "A place to learn" };
  const calls: unknown[] = [];
  const actions = {
    update: async (data: object) => { calls.push(data); if (calls.length === 1) throw new Error("offline"); },
    upload: async () => { calls.push("logo"); },
    finish: async () => { calls.push("finish"); },
  };
  const retry = await finishPage({ ...fields, logo: new File([], "logo.png"), finish: true }, actions);
  assert.deepEqual(retry, fields);
  assert.deepEqual(await finishPage(retry, actions), {});
  assert.deepEqual(calls, [fields, "logo", "finish", fields]);
});

test("company websites work as external links and can be omitted", () => {
  assert.equal(companyWebsite("  "), "");
  assert.equal(companyWebsite(" example.org "), "https://example.org/");
  assert.equal(companyWebsite("http://example.org/jobs"), "http://example.org/jobs");
  for (const invalid of ["example", "two words", "ftp://example.org", "javascript:example.org", "https://name@example.org"]) {
    assert.equal(companyWebsite(invalid), null);
  }
});

test("logo checks match the existing image upload limits", () => {
  for (const type of ["image/png", "image/jpeg", "image/webp"]) {
    assert.equal(logoProblem({ size: 100, type }), null);
  }
  assert.ok(logoProblem({ size: 200, type: "image/svg+xml" }));
  assert.ok(logoProblem({ size: 5 * 1024 * 1024, type: "image/jpeg" }));
  assert.ok(logoProblem({ size: 0, type: "image/png" }));
});

test("after publication a logo failure still finishes setup, retry uploads only the logo", async () => {
  const logo = new File(["logo"], "logo.png", { type: "image/png" });
  const calls: string[] = [];
  const actions = {
    upload: async (file: File) => {
      calls.push(file.name);
      if (calls.length === 2) throw new Error("upload failed");
    },
    update: async ({ tagline }: { tagline?: string }) => { calls.push(tagline ?? ""); },
    finish: async () => { calls.push("finish"); },
  };
  const remaining = await finishPage({ logo, tagline: "Example", finish: true }, actions);
  assert.deepEqual(calls, ["Example", "logo.png", "finish"]);
  assert.deepEqual(remaining, { logo });
  assert.deepEqual(await finishPage(remaining, actions), {});
  assert.deepEqual(calls, ["Example", "logo.png", "finish", "logo.png"]);
});

test("optional branding is skipped, and failures preserve just the outstanding steps", async () => {
  const calls: string[] = [];
  const actions = {
    upload: async () => { calls.push("upload"); },
    update: async () => { calls.push("tagline"); throw new Error("save failed"); },
    finish: async () => { calls.push("finish"); throw new Error("offline"); },
  };
  assert.deepEqual(await finishPage({ finish: true, tagline: "" }, actions), { finish: true });
  assert.deepEqual(calls, ["finish"]);
  const tasks = { finish: true, tagline: "One line" };
  assert.deepEqual(await finishPage(tasks, actions), tasks);
  assert.deepEqual(calls, ["finish", "tagline", "finish"]);
});
