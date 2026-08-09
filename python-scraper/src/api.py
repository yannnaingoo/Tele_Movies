import secrets
from typing import Optional

from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.config import settings
from src.extractors.xvideos_xnxx import ExtractError, extract_video
from src.main import run_all
from src.services.category_map import CATEGORY_KEYWORDS, normalize_scrape_options, provider_listing_urls

app = FastAPI(
    title="MMTele Python scraper worker",
    description=(
        "Scraper worker + on-demand XNXX/XVideos extractor. "
        "Playback proxying remains in Next.js (/api/proxy-stream)."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ExtractBody(BaseModel):
    url: str = Field(..., min_length=8, description="XNXX or XVideos video page URL")


class RunBody(BaseModel):
    category: Optional[str] = Field(
        default=None,
        description='Site category name/slug, e.g. "Asian", "japanese", "MILF"',
    )
    keyword: Optional[str] = Field(
        default=None,
        description="Free-text search override (wins over category keyword mapping)",
    )
    page: int = Field(default=1, ge=1, le=100)
    limit: int = Field(default=20, ge=1, le=60, description="Max videos per API source")
    api_only: bool = Field(
        default=False,
        description="If true, only run EPorner/RedTube API fetchers (skip HTML sources)",
    )
    active_providers: Optional[list[str]] = Field(
        default=None,
        description='Optional one-run provider filter, e.g. ["xvideos","xnxx"]',
    )


@app.get("/")
def root():
    """Health check — visiting http://127.0.0.1:8000/ should return ok."""
    return {
        "status": "ok",
        "service": "mmtele-python-scraper",
        "endpoints": {
            "GET /": "health",
            "GET /health": "health",
            "GET /api/extract": "extract XNXX/XVideos metadata + stream (query: url=)",
            "POST /api/extract": "extract XNXX/XVideos metadata + stream (JSON body: {url})",
            "GET /api/categories": "known scrape category keyword map",
            "POST /run": "queue a scraper run (token; optional category/keyword/page/limit/active_providers)",
        },
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/categories")
def list_scrape_categories():
    """Known category → provider search keyword mappings."""
    return {
        "categories": [
            {"slug": slug, "keyword": keyword}
            for slug, keyword in sorted(CATEGORY_KEYWORDS.items())
            if " " not in slug  # skip alias keys like "3d animation"
        ]
    }


@app.get("/api/extract")
def extract_get(url: str = Query(..., min_length=8, description="XNXX or XVideos URL")):
    return _run_extract(url)


@app.post("/api/extract")
def extract_post(body: ExtractBody):
    return _run_extract(body.url)


def _run_extract(url: str) -> dict:
    try:
        result = extract_video(url)
    except ExtractError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Extraction failed: {exc}") from exc

    payload = result.to_dict()
    if not payload.get("stream_url") and not payload.get("embed_url"):
        raise HTTPException(status_code=502, detail="No playable stream or embed URL found")
    return payload


@app.post("/run")
async def run(
    request: Request,
    background_tasks: BackgroundTasks,
    x_scraper_token: Optional[str] = Header(default=None),
):
    if (
        not settings.scraper_trigger_token
        or not x_scraper_token
        or not secrets.compare_digest(x_scraper_token, settings.scraper_trigger_token)
    ):
        raise HTTPException(status_code=401, detail="Invalid scraper token")

    raw: dict = {}
    try:
        parsed = await request.json()
        if isinstance(parsed, dict):
            raw = parsed
    except Exception:
        raw = {}

    try:
        payload = RunBody.model_validate(raw) if raw else RunBody(
            keyword=settings.api_fetch_query,
            limit=settings.api_fetch_per_page,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid scrape options: {exc}") from exc

    options = normalize_scrape_options(
        category=payload.category,
        keyword=payload.keyword,
        page=payload.page,
        limit=payload.limit,
        api_only=payload.api_only,
        active_providers=payload.active_providers,
    )
    # Fresh DB read happens inside run_all(); overlapping triggers are ignored via lock.
    background_tasks.add_task(run_all, options)
    return {
        "accepted": True,
        "message": "Scraper queued; each run reloads enabled sources from the database.",
        "options": {
            "category": options.category,
            "keyword": options.keyword,
            "search_term": options.search_term,
            "page": options.page,
            "limit": options.limit,
            "api_only": options.api_only,
            "category_slug": options.category_slug,
            "category_label": options.category_label,
            "active_providers": list(options.active_providers or []),
            "listing_urls": provider_listing_urls(options) if (options.category or options.keyword) else {},
        },
    }
