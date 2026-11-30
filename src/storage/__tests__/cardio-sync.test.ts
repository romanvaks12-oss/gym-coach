import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "../db";
import { pullReplace, syncNow } from "../sync";
import { DEFAULT_SETTINGS } from "../../types";

beforeEach(() => { vi.stubGlobal("window", globalThis); });
const settings = { ...DEFAULT_SETTINGS, syncUrl: "https://script.google.com/macros/s/test/exec", syncToken: "test" };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("keeps cardio pending if an old deployment ignores runs", async () => {
  vi.spyOn(db, "getAll").mockImplementation(async store =>
    store === "runs" ? [{ id: "swim", pendingSync: true }] : []);
  const write = vi.spyOn(db, "putMany");
  vi.stubGlobal("fetch", async () => Response.json({ ok: true, pushed: { workouts: 0 } }));
  expect((await syncNow(settings)).error).toContain("не подтвердила");
  expect(write).not.toHaveBeenCalled();
});

it("rejects a replacement from a pre-cardio deployment before clearing data", async () => {
  const clear = vi.spyOn(db, "clear");
  vi.stubGlobal("fetch", async () => Response.json({ ok: true, data: { workouts: [], sets: [], body: [] } }));
  expect((await pullReplace(settings)).error).toContain("кардио");
  expect(clear).not.toHaveBeenCalled();
});
