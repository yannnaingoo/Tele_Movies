from dataclasses import dataclass
from typing import Optional, Tuple


@dataclass(frozen=True)
class VideoCandidate:
    source_name: str
    source_url: str
    title: str
    description: str = ""
    thumbnail_url: Optional[str] = None
    stream_url: Optional[str] = None
    embed_url: Optional[str] = None
    # Optional category slugs to attach after insert (e.g. ["asian"]).
    category_slugs: Tuple[str, ...] = ()
