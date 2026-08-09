import type { VideoCandidate } from "@/lib/scraper/types";

const DISALLOWED =
  /\b(minor|underage|schoolgirl|schoolboy|teen|rape|forced|incest|drugged|sleeping)\b|ကျောင်းသူ|အဓမ္မ/i;

export function rejectionReason(candidate: VideoCandidate): string | null {
  const text = `${candidate.title} ${candidate.description ?? ""}`;
  if (DISALLOWED.test(text)) return "disallowed or ambiguous age/consent signal";
  if (!candidate.streamUrl && !candidate.embedUrl) return "missing authorized playback URL";
  if (!candidate.sourceUrl.startsWith("https://")) return "invalid source URL";
  return null;
}
