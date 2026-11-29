"""Versioned /v1 API routes for the MVP."""

import duckdb
from fastapi import APIRouter, Depends, HTTPException

from ..copilot import run_copilot
from ..db import get_connection
from ..intelligence import compute_country_intelligence
from ..models import (
    CopilotRequest,
    CopilotResponse,
    CountryIntelligenceOut,
)

router = APIRouter(prefix="/v1", tags=["v1"])


@router.get(
    "/countries/{iso3}/intelligence",
    response_model=CountryIntelligenceOut,
)
def country_intelligence(
    iso3: str,
    conn: duckdb.DuckDBPyConnection = Depends(get_connection),
):
    """Country digital twin: scores, coverage, headline values and forecasts."""
    payload = compute_country_intelligence(conn, iso3)
    if payload is None:
        raise HTTPException(status_code=404, detail=f"Unknown country: {iso3!r}")
    return payload


@router.post("/copilot/ask", response_model=CopilotResponse)
def copilot_ask(
    request: CopilotRequest,
    conn: duckdb.DuckDBPyConnection = Depends(get_connection),
):
    """Grounded copilot answer with citations and tool trace."""
    return run_copilot(conn, request.question, request.country_iso3)
