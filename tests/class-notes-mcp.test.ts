import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { handleMcp, McpUnauthorized } = await import("@/lib/class-notes/mcp");
const oauth = await import("@/lib/class-notes/oauth");

const be = (canWrite: boolean, data: unknown = { ok: true }, error: { code?: string; message: string } | null = null) => {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  return {
    calls,
    backend: {
      canWrite,
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return { data, error };
      },
    },
  };
};
const call = (name: string, args: Record<string, unknown>) => ({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name, arguments: args },
});
const CLASS = "3f0c2a4e-1b2c-4d5e-8f90-123456789abc";

describe("Class Notes MCP", () => {
  it("hides the save tool from a read-only connection", async () => {
    const r = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, be(false).backend)) as {
      result: { tools: { name: string }[] };
    };
    expect(r.result.tools.map((t) => t.name)).toEqual(["list_courses", "find_classes", "get_class"]);
  });

  it("refuses to save without the user's approval or write right", async () => {
    const w = be(true);
    const a = (await handleMcp(call("save_class_notes", { class_id: CLASS, topics: [{ title: "x", notes: [] }] }), w.backend)) as {
      result: { isError: boolean };
    };
    expect(a.result.isError).toBe(true);
    expect(w.calls).toHaveLength(0);
    const r = be(false);
    const b = (await handleMcp(
      call("save_class_notes", { class_id: CLASS, user_approved: true, topics: [{ title: "x", notes: [] }] }),
      r.backend,
    )) as { result: { isError: boolean } };
    expect(b.result.isError).toBe(true);
    expect(r.calls).toHaveLength(0);
  });

  it("saves an approved draft into the class", async () => {
    const w = be(true);
    const topics = [{ title: "Sabr", notes: [{ kind: "point", text: "A" }] }];
    await handleMcp(call("save_class_notes", { class_id: CLASS, user_approved: true, topics }), w.backend);
    expect(w.calls).toEqual([{ fn: "gpt_class_save_notes", args: { p_class_id: CLASS, p_topics: topics } }]);
  });

  it("passes find filters and checks dates", async () => {
    const w = be(true, []);
    const bad = (await handleMcp(call("find_classes", { date_from: "19/12/2026" }), w.backend)) as {
      result: { isError: boolean };
    };
    expect(bad.result.isError).toBe(true);
    await handleMcp(call("find_classes", { course: " Tafseer ", date_from: "2026-12-01" }), w.backend);
    expect(w.calls[0].args).toMatchObject({ p_course: "Tafseer", p_date_from: "2026-12-01", p_topic: null });
  });

  it("turns a stopped token into an authorization failure", async () => {
    const w = be(true, null, { code: "42501", message: "stopped" });
    await expect(handleMcp(call("list_courses", {}), w.backend)).rejects.toBeInstanceOf(McpUnauthorized);
  });
});

describe("Class Notes OAuth", () => {
  it("seals and opens a token only with the same key and kind", () => {
    const key = Buffer.alloc(32, 7);
    const s = oauth.seal({ k: "at", t: "ssacn_x", s: oauth.scopeOf(true) }, key);
    expect(oauth.isSealed(s)).toBe(true);
    expect(oauth.unseal(s, "at", key)?.t).toBe("ssacn_x");
    expect(oauth.unseal(s, "rt", key)).toBeNull();
    expect(oauth.unseal(s, "at", Buffer.alloc(32, 8))).toBeNull();
  });

  it("sends codes only to ChatGPT", () => {
    expect(oauth.allowedRedirect("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
    expect(oauth.allowedRedirect("https://evil.com/?x=chatgpt.com")).toBe(false);
    expect(oauth.allowedRedirect("http://chatgpt.com/cb")).toBe(false);
  });
});
