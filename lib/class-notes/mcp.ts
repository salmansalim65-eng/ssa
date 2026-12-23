import "server-only";

/**
 * The SSA Class Notes MCP server (Streamable HTTP, JSON-RPC 2.0, stateless, JSON
 * answers), so an assistant such as ChatGPT ("Sara") can, with a Class Notes token:
 *  - list the courses and find classes by course, topic, date or text;
 *  - read a class with its topics and the notes already in it;
 *  - save its WRITTEN notes into that same class, topic by topic, as a draft —
 *    only after the user approved them, never a new class, never a final one.
 * No audio is sent or stored. The core.gpt_class_* functions (migration 0156)
 * check the token on every call.
 */

export const MCP_PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const SERVER_INFO = { name: "ssa-class-notes", title: "SSA Class Notes", version: "1.0.0" };

type Json = Record<string, unknown>;
export type RpcResult = { data: unknown; error: { code?: string; message: string } | null };
export type McpBackend = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  /** false for a read-only connection: save_class_notes is not offered or run */
  canWrite: boolean;
};
type JsonRpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: unknown };

const date = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "YYYY-MM-DD" };
const classId = { type: "string", description: "The class_id from find_classes" };
const readOnly = { readOnlyHint: true, openWorldHint: false };

export const MCP_TOOLS = [
  {
    name: "list_courses",
    title: "List courses",
    description: "The courses in SSA Class Notes, with how many classes each has.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: readOnly,
  },
  {
    name: "find_classes",
    title: "Find classes",
    description:
      "Find classes by course, topic, a date range or any text in a title, topic or note. Newest first, at most 50. Each result has class_id, course, title, class_date (YYYY-MM-DD), status (draft/final) and its topic titles.",
    inputSchema: {
      type: "object",
      properties: {
        course: { type: "string", description: "Part of the course name" },
        topic: { type: "string", description: "Part of a topic title" },
        date_from: date,
        date_to: date,
        text: { type: "string", description: "Any words in a title, topic or note" },
      },
      additionalProperties: false,
    },
    annotations: readOnly,
  },
  {
    name: "get_class",
    title: "Read a class",
    description:
      "One class: course, title, date, status and its topics (topic_id, title) with the notes already saved under each (kind, text, needs_verification, source: assistant or manual).",
    inputSchema: { type: "object", properties: { class_id: classId }, required: ["class_id"], additionalProperties: false },
    annotations: readOnly,
  },
  {
    name: "save_class_notes",
    title: "Save class notes (draft)",
    description:
      "Save the written notes of a class into that existing class, topic by topic, as a draft. Call ONLY after showing the user the full notes and the user clearly approved saving them. Give each topic its topic_id from get_class, or its exact title; a title the class does not have yet becomes a new topic. Your earlier notes in each topic sent are replaced (sending again makes no second copy); notes the user wrote or corrected in SSA are kept. Put every point, example and reference said in class, in detail. Mark anything unclear (a word, a name, an ayah/hadith/book reference) with needs_verification and say what is unclear in verification_note; never invent it.",
    inputSchema: {
      type: "object",
      properties: {
        class_id: classId,
        user_approved: {
          type: "boolean",
          const: true,
          description: "true only when the user has seen these notes and said to save them",
        },
        topics: {
          type: "array",
          minItems: 1,
          maxItems: 60,
          items: {
            type: "object",
            properties: {
              topic_id: { type: "string", description: "From get_class, when the topic already exists" },
              title: { type: "string", description: "The topic's title" },
              notes: {
                type: "array",
                maxItems: 400,
                items: {
                  type: "object",
                  properties: {
                    kind: { type: "string", enum: ["point", "example", "reference"] },
                    text: { type: "string", description: "The note, in full" },
                    needs_verification: { type: "boolean" },
                    verification_note: { type: "string", description: "What is unclear and needs checking" },
                    ayah: {
                      type: "string",
                      pattern: "^[0-9]{1,3}:[0-9]{1,3}$",
                      description:
                        'The ayah this note explains, as "surah:ayah" — 17:1 for Bani Israeel, ayah 1. Give it for a tafsir note so the note shows beside that ayah on the mushaf page. Never a page number, and never guessed: leave it out if the class did not say which ayah.',
                    },
                  },
                  required: ["kind", "text"],
                  additionalProperties: false,
                },
              },
            },
            required: ["title", "notes"],
            additionalProperties: false,
          },
        },
      },
      required: ["class_id", "user_approved", "topics"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

const WRITE_TOOLS = new Set(["save_class_notes"]);

const ok = (id: JsonRpcRequest["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const fail = (id: JsonRpcRequest["id"], code: number, message: string) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message },
});
const toolResult = (data: unknown) => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
  structuredContent: Array.isArray(data) ? { items: data } : data,
});
const toolError = (message: string) => ({ content: [{ type: "text", text: message }], isError: true });

/** A token problem: the HTTP layer answers 401 for it. */
export class McpUnauthorized extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);

async function callTool(name: string, args: Json, be: McpBackend) {
  const db = async (fn: string, a: Record<string, unknown>) => {
    const r = await be.rpc(fn, a);
    if (r.error?.code === "42501") throw new McpUnauthorized(r.error.message);
    return r;
  };
  const reply = (r: RpcResult) => (r.error ? toolError(r.error.message) : toolResult(r.data));

  switch (name) {
    case "list_courses": {
      const r = await db("gpt_class_courses", {});
      return r.error ? toolError(r.error.message) : toolResult({ courses: r.data ?? [] });
    }
    case "find_classes": {
      for (const k of ["date_from", "date_to"] as const)
        if (args[k] != null && !(typeof args[k] === "string" && DATE.test(args[k] as string)))
          return toolError(`${k} must be YYYY-MM-DD.`);
      const r = await db("gpt_class_find", {
        p_course: str(args.course),
        p_topic: str(args.topic),
        p_date_from: args.date_from ?? null,
        p_date_to: args.date_to ?? null,
        p_text: str(args.text),
      });
      return r.error ? toolError(r.error.message) : toolResult({ classes: r.data ?? [] });
    }
    case "get_class": {
      if (typeof args.class_id !== "string" || !UUID.test(args.class_id))
        return toolError("Give class_id from find_classes.");
      return reply(await db("gpt_class_get", { p_class_id: args.class_id }));
    }
    case "save_class_notes": {
      if (!be.canWrite)
        return toolError(
          'This connection may only read. To save notes, reconnect SSA Class Notes in ChatGPT and tick "Also save written notes".',
        );
      if (args.user_approved !== true)
        return toolError("Show the user the full notes first, and save only after they say to (user_approved: true).");
      if (typeof args.class_id !== "string" || !UUID.test(args.class_id))
        return toolError("Give class_id from find_classes.");
      if (!Array.isArray(args.topics) || !args.topics.length) return toolError("Give topics: [{title, notes: [...]}].");
      return reply(await db("gpt_class_save_notes", { p_class_id: args.class_id, p_topics: args.topics }));
    }
    default:
      return null;
  }
}

const INSTRUCTIONS =
  "SSA Class Notes. Find the class with find_classes and read it with get_class (its topics and notes). " +
  "Write the class as WRITTEN notes, topic by topic: every point, example and reference said in class, in detail — not a short summary; do not drop anything. " +
  "Never invent: anything unclear (a word, a name, a verse, hadith or book reference) gets needs_verification with what is unclear. " +
  'In a tafsir class, tag each note with the ayah it explains ("surah:ayah", e.g. 17:1) so it shows beside that ayah on the mushaf page; leave it out rather than guess. ' +
  "No audio is sent or stored here. Show the user the full notes first; call save_class_notes only after they approve. " +
  "Save into the same class and its matching topics; sending again replaces your earlier notes (no second copy). " +
  "You cannot make a class: if it does not exist, ask the user to add it in SSA › Class Notes. Show dates to the user as dd/mm/yyyy.";

/** One JSON-RPC message → its answer (null for a notification). */
export async function handleMcp(msg: JsonRpcRequest, be: McpBackend): Promise<Json | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return fail(msg?.id, -32600, "Invalid Request");
  const isNotification = msg.id === undefined;
  const params = (msg.params ?? {}) as Json;
  switch (msg.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return ok(msg.id, {
        protocolVersion: MCP_PROTOCOLS.includes(asked) ? asked : MCP_PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(msg.id, {});
    case "tools/list":
      return ok(msg.id, { tools: be.canWrite ? MCP_TOOLS : MCP_TOOLS.filter((t) => !WRITE_TOOLS.has(t.name)) });
    case "tools/call": {
      const name = typeof params.name === "string" ? params.name : "";
      const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Json;
      const result = await callTool(name, args, be);
      return result ? ok(msg.id, result) : fail(msg.id, -32602, `Unknown tool: ${name}`);
    }
    default:
      if (isNotification) return null;
      return fail(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}
