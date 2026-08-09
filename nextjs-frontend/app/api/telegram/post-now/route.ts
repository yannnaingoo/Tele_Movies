import { POST as adminPostNow, GET as adminGetQueue } from "@/app/api/admin/telegram/post-now/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Alias path requested by admin tooling: /api/telegram/post-now */
export const POST = adminPostNow;
export const GET = adminGetQueue;
