"""Configuration for the Phase 1 ingestion layer."""

from dataclasses import dataclass
from pathlib import Path

from pipeline.config import WB_BASE_URL


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
RAW_DATA_DIR = DATA_DIR / "raw"
INGEST_DB_PATH = DATA_DIR / "ingest.duckdb"
DLT_PIPELINES_DIR = DATA_DIR / ".dlt"

DLT_VERSION = "1.32.0"
RAW_MANIFEST_SCHEMA_VERSION = 1


@dataclass(frozen=True)
class LicenseConfig:
    """License metadata attached to every raw vintage."""

    name: str
    url: str


@dataclass(frozen=True)
class SourceConfig:
    """Configuration shared by datasets from one publisher."""

    key: str
    name: str
    base_url: str
    license: LicenseConfig


@dataclass(frozen=True)
class DatasetConfig:
    """Configuration for one ingested dataset."""

    key: str
    name: str
    source_key: str
    endpoint_template: str
    raw_path: Path


WORLD_BANK_LICENSE = LicenseConfig(
    name="Creative Commons Attribution 4.0 International",
    url="https://datacatalog.worldbank.org/public-licenses",
)

WORLD_BANK = SourceConfig(
    key="worldbank",
    name="World Bank",
    base_url=WB_BASE_URL,
    license=WORLD_BANK_LICENSE,
)

WORLD_BANK_WDI = DatasetConfig(
    key="wdi",
    name="World Development Indicators",
    source_key=WORLD_BANK.key,
    endpoint_template=(
        f"{WB_BASE_URL}/country/{{countries}}/indicator/{{indicator}}"
    ),
    raw_path=RAW_DATA_DIR / WORLD_BANK.key / "wdi",
)

SOURCES = {
    WORLD_BANK.key: WORLD_BANK,
}

DATASETS = {
    f"{WORLD_BANK.key}.{WORLD_BANK_WDI.key}": WORLD_BANK_WDI,
}
