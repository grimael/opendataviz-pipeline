"""Pydantic response models for the OpenDataViz API."""

from pydantic import BaseModel


class IndicatorOut(BaseModel):
    code: str
    name: str
    category: str
    unit: str
    short_name: str


class CountryOut(BaseModel):
    iso3: str
    iso2: str
    name: str
    region: str
    income_level: str | None = None
    capital_city: str | None = None
    latitude: float | None = None
    longitude: float | None = None


class DataPoint(BaseModel):
    country_iso3: str
    country_name: str
    year: int
    value: float | None
    is_imputed: bool
    imputation_method: str | None = None


class ProjectionPoint(BaseModel):
    country_iso3: str
    country_name: str
    year: int
    projected_value: float
    method: str
    # Legacy field. New projections store NULL.
    confidence: float | None = None
    lower_80: float | None = None
    upper_80: float | None = None
    lower_95: float | None = None
    upper_95: float | None = None
    mase: float | None = None
    n_backtest: int | None = None
    is_reliable: bool | None = None
    is_plausible: bool | None = None
    was_clipped: bool | None = None
    base_year: int | None = None


class HealthStatus(BaseModel):
    status: str
    database: str
    total_facts: int
    total_imputed: int
    total_projections: int
    total_reliable_projections: int
    llm_provider: str
    llm_configured: bool
    llm_model: str
    last_quality_score: float | None = None
    last_quality_run: str | None = None


class ScoreComponentOut(BaseModel):
    indicator: str
    label: str
    value: float
    year: int
    is_imputed: bool
    percentile: float


class ScoreOut(BaseModel):
    key: str
    label: str
    score: float | None = None
    coverage: float
    components: list[ScoreComponentOut]


class CoverageOut(BaseModel):
    indicators: int
    observed: int
    imputed: int
    observed_pct: float


class HeadlineValueOut(BaseModel):
    value: float
    year: int
    is_imputed: bool


class RankOut(BaseModel):
    indicator: str
    value: float
    year: int
    is_imputed: bool
    continent_rank: int | None = None
    region: str | None = None
    region_rank: int | None = None
    region_size: int


class CountryProjectionOut(BaseModel):
    indicator: str
    year: int
    value: float
    method: str
    mase: float | None = None
    lower_80: float | None = None
    upper_80: float | None = None


class CountryIntelligenceOut(BaseModel):
    iso3: str
    iso2: str | None = None
    name: str
    region: str | None = None
    income_level: str | None = None
    capital_city: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    scores: list[ScoreOut]
    coverage: CoverageOut
    headline: dict[str, HeadlineValueOut | None]
    ranks: list[RankOut]
    projections: list[CountryProjectionOut]
