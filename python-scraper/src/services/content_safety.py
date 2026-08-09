import re
from typing import Optional
from src.models import VideoCandidate

# Deliberately conservative: route uncertain items to manual review rather than publish them.
DISALLOWED = re.compile(r"\b(minor|underage|schoolgirl|schoolboy|teen|rape|forced|incest|drugged|sleeping)\b|ကျောင်းသူ|အဓမ္မ", re.I)

def rejection_reason(candidate: VideoCandidate) -> Optional[str]:
    text = f"{candidate.title} {candidate.description}"
    if DISALLOWED.search(text): return "disallowed or ambiguous age/consent signal"
    if not (candidate.stream_url or candidate.embed_url): return "missing authorized playback URL"
    if not candidate.source_url.startswith("https://"): return "invalid source URL"
    return None
