import { authServerMetadata, originOf } from "@/lib/class-notes/oauth";

export const dynamic = "force-dynamic";

/** OAuth authorization-server metadata for the Class Notes MCP server's sign-in. */
export function GET(request: Request) {
  return Response.json(authServerMetadata(originOf(request.headers, request.url)), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
  });
}
