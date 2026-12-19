import { originOf, resourceMetadata } from "@/lib/class-notes/oauth";

export const dynamic = "force-dynamic";

/** OAuth protected-resource metadata for the Class Notes MCP server. */
export function GET(request: Request) {
  return Response.json(resourceMetadata(originOf(request.headers, request.url)), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
  });
}
