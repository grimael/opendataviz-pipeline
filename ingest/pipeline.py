"""dlt pipeline factory and World Bank ingestion entry point."""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from time import perf_counter
from typing import Any

import dlt
import pyarrow as pa

from ingest.config import (
    DLT_PIPELINES_DIR,
    DLT_VERSION,
    INGEST_DB_PATH,
    WORLD_BANK,
    WORLD_BANK_WDI,
)
from ingest.raw_store import RawStore, StoredVintage
from ingest.sources.worldbank import (
    Fetch,
    WDI_COLUMNS,
    resolve_indicator_codes,
    worldbank_resource,
)


WDI_PARQUET_SCHEMA = pa.schema(
    [
        pa.field("country_iso3", pa.string(), nullable=False),
        pa.field("country_name", pa.string(), nullable=False),
        pa.field("indicator_code", pa.string(), nullable=False),
        pa.field("indicator_name", pa.string(), nullable=False),
        pa.field("year", pa.int64(), nullable=False),
        pa.field("value", pa.float64(), nullable=True),
        pa.field("unit", pa.string(), nullable=True),
        pa.field("obs_status", pa.string(), nullable=True),
        pa.field("decimal", pa.int64(), nullable=True),
    ]
)


class EmptyExtractionError(RuntimeError):
    """Raised when an extraction contains no retained observations."""

    def __init__(
        self,
        *,
        endpoint: str,
        indicators: tuple[str, ...],
        start_year: int,
        end_year: int,
    ) -> None:
        self.endpoint = endpoint
        self.indicators = indicators
        self.start_year = start_year
        self.end_year = end_year

        indicator_list = ", ".join(indicators)
        super().__init__(
            "World Bank extraction returned no retained rows: "
            f"endpoint={endpoint}, indicators={indicator_list}, "
            f"period={start_year}:{end_year}. Check the API response "
            "and filters, or pass --allow-empty to archive an "
            "intentional empty result."
        )


class DuckDBLoadAfterArchiveError(RuntimeError):
    """Raised when DuckDB loading fails after raw archive publication."""

    def __init__(self, stored: StoredVintage) -> None:
        self.run_id = stored.run_id
        self.vintage_dir = stored.vintage_dir
        self.parquet_path = stored.parquet_path
        self.manifest_path = stored.manifest_path

        super().__init__(
            "DuckDB/dlt load failed after the raw archive was "
            f"published. run_id={stored.run_id}; "
            f"vintage_dir={stored.vintage_dir}; "
            f"parquet_path={stored.parquet_path}; "
            f"manifest_path={stored.manifest_path}. "
            "The archive remains valid and can be used for an "
            "offline reload without another network extraction."
        )


@dataclass(frozen=True)
class IngestResult:
    """User-facing result of one completed ingestion run."""

    vintage_dir: Path
    parquet_path: Path
    manifest_path: Path
    run_id: str
    row_count: int
    sha256: str
    reused_existing_file: bool
    duration_seconds: float


def make_pipeline(
    *,
    database_path: Path = INGEST_DB_PATH,
    pipelines_dir: Path = DLT_PIPELINES_DIR,
) -> Any:
    """Create the isolated DuckDB-backed dlt pipeline."""
    database_path = Path(database_path)
    pipelines_dir = Path(pipelines_dir)

    database_path.parent.mkdir(parents=True, exist_ok=True)
    pipelines_dir.mkdir(parents=True, exist_ok=True)

    return dlt.pipeline(
        pipeline_name="worldbank_wdi_ingest",
        destination=dlt.destinations.duckdb(
            str(database_path)
        ),
        dataset_name="raw_worldbank",
        pipelines_dir=str(pipelines_dir),
        dev_mode=False,
    )


def _new_run_id(now: datetime) -> str:
    timestamp = now.strftime("%Y%m%dT%H%M%S%fZ")
    return f"{timestamp}-{secrets.token_hex(4)}"


def run_worldbank_ingestion(
    *,
    start_year: int,
    end_year: int,
    indicators: list[str] | tuple[str, ...] | None = None,
    fetch: Fetch | None = None,
    dlt_pipeline: Any | None = None,
    raw_store: RawStore | None = None,
    now: datetime | None = None,
    run_id: str | None = None,
    allow_empty: bool = False,
) -> IngestResult:
    """Archive one WDI extraction, then load it into DuckDB."""
    started_at = perf_counter()
    retrieved_at = now or datetime.now(UTC)

    if (
        retrieved_at.tzinfo is None
        or retrieved_at.utcoffset() is None
    ):
        raise ValueError("now must be timezone-aware")

    if start_year > end_year:
        raise ValueError(
            "start_year must be lower than or equal to end_year"
        )

    indicator_codes = resolve_indicator_codes(indicators)
    resolved_run_id = run_id or _new_run_id(retrieved_at)
    vintage = retrieved_at.date()

    extraction = worldbank_resource(
        start_year=start_year,
        end_year=end_year,
        indicator_codes=indicator_codes,
        fetch=fetch,
    )
    raw_rows = [dict(row) for row in extraction]

    raw_rows.sort(
        key=lambda row: (
            row["indicator_code"],
            row["country_iso3"],
            row["year"],
        )
    )

    if not raw_rows and not allow_empty:
        raise EmptyExtractionError(
            endpoint=WORLD_BANK_WDI.endpoint_template,
            indicators=indicator_codes,
            start_year=start_year,
            end_year=end_year,
        )

    store = raw_store or RawStore()
    stored = store.write_vintage(
        raw_rows,
        source=WORLD_BANK.key,
        dataset=WORLD_BANK_WDI.key,
        endpoint=WORLD_BANK_WDI.endpoint_template,
        license_info={
            "name": WORLD_BANK.license.name,
            "url": WORLD_BANK.license.url,
        },
        vintage=vintage,
        retrieved_at=retrieved_at,
        run_id=resolved_run_id,
        run_metadata={
            "dlt_version": DLT_VERSION,
            "indicators": list(indicator_codes),
            "start_year": start_year,
            "end_year": end_year,
        },
        parquet_schema=WDI_PARQUET_SCHEMA,
    )

    def tagged_rows():
        for row in raw_rows:
            yield {
                **row,
                "vintage": vintage.isoformat(),
                "run_id": resolved_run_id,
                "retrieved_at": retrieved_at.isoformat(),
            }

    resource = dlt.resource(
        tagged_rows(),
        name="observations",
        write_disposition="append",
        columns=WDI_COLUMNS,
    )

    try:
        pipeline = dlt_pipeline or make_pipeline()
        pipeline.run(
            resource,
            loader_file_format="parquet",
        )
    except Exception as exc:
        raise DuckDBLoadAfterArchiveError(stored) from exc

    return IngestResult(
        vintage_dir=stored.vintage_dir,
        parquet_path=stored.parquet_path,
        manifest_path=stored.manifest_path,
        run_id=stored.run_id,
        row_count=stored.row_count,
        sha256=stored.sha256,
        reused_existing_file=stored.reused_existing_file,
        duration_seconds=perf_counter() - started_at,
    )
