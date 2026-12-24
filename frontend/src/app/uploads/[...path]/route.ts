import { proxyLocalApi } from "@/shared/server/localApiProxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };

async function handle(req: Request, context: RouteContext) {
  const { path } = await context.params;
  return proxyLocalApi(req, `/uploads/${path.join("/")}`);
}

export const GET = handle;
export const HEAD = handle;
