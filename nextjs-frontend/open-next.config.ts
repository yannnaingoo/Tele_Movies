import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// R2 incremental cache can be enabled later by adding a NEXT_INC_CACHE_R2_BUCKET binding
// in wrangler.jsonc and passing r2IncrementalCache here.
export default defineCloudflareConfig({});
