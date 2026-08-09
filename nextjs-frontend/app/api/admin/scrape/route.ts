import { POST as discoverRunPost } from "@/app/api/admin/discover/run/route";

export const runtime = "nodejs";

/** Alias for Admin scrape trigger: POST /api/admin/scrape { category, limit, … } */
export const POST = discoverRunPost;
