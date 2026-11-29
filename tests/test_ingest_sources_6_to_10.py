"""Tests for the 10 multi-source ingestion connectors."""

from __future__ import annotations

import pytest

from ingest.config import (
    AFDB_INDICATORS_BY_CODE,
    COMTRADE_INDICATORS_BY_CODE,
    ITU_INDICATORS_BY_CODE,
    UNESCO_INDICATORS_BY_CODE,
    WHO_INDICATORS_BY_CODE,
)
from ingest.sources.afdb import parse_afdb_data, resolve_indicator_codes as resolve_afdb
from ingest.sources.comtrade import parse_comtrade_data, resolve_indicator_codes as resolve_comtrade
from ingest.sources.itu import parse_itu_data, resolve_indicator_codes as resolve_itu
from ingest.sources.unesco import parse_unesco_sdmx, resolve_indicator_codes as resolve_unesco
from ingest.sources.who import parse_who_data, resolve_indicator_codes as resolve_who


def test_sources_indicators_resolution():
    """All connectors resolve their configured indicators properly."""
    assert len(resolve_who(None)) == len(WHO_INDICATORS_BY_CODE)
    assert len(resolve_itu(None)) == len(ITU_INDICATORS_BY_CODE)
    assert len(resolve_unesco(None)) == len(UNESCO_INDICATORS_BY_CODE)
    assert len(resolve_comtrade(None)) == len(COMTRADE_INDICATORS_BY_CODE)
    assert len(resolve_afdb(None)) == len(AFDB_INDICATORS_BY_CODE)


def test_who_parsing():
    fake_who = {
        "value": [
            {"SpatialDim": "GHA", "TimeDim": 2023, "NumericValue": 64.1},
            {"SpatialDim": "USA", "TimeDim": 2023, "NumericValue": 78.5},
        ]
    }
    rows = parse_who_data(fake_who, "WHOSIS_000001", "Life expectancy", "years")
    assert len(rows) == 1
    assert rows[0]["country_iso3"] == "GHA"
    assert rows[0]["value"] == 64.1
    assert rows[0]["source"] == "who"


def test_itu_parsing():
    fake_itu = {
        "data": [
            {"iso3": "RWA", "year": 2023, "value": 34.2},
            {"iso3": "FRA", "year": 2023, "value": 89.0},
        ]
    }
    rows = parse_itu_data(fake_itu, "INT_USERS", "Internet users", "%")
    assert len(rows) == 1
    assert rows[0]["country_iso3"] == "RWA"
    assert rows[0]["value"] == 34.2
    assert rows[0]["source"] == "itu"


def test_comtrade_parsing():
    fake_comtrade = {
        "data": [
            {"reporterISO": "ZAF", "period": 2023, "primaryValue": 110500000000.0},
            {"reporterISO": "CHN", "period": 2023, "primaryValue": 3000000000000.0},
        ]
    }
    rows = parse_comtrade_data(fake_comtrade, "TOTAL_EXPORT", "Exports", "USD")
    assert len(rows) == 1
    assert rows[0]["country_iso3"] == "ZAF"
    assert rows[0]["value"] == 110500000000.0
    assert rows[0]["source"] == "comtrade"


def test_afdb_parsing():
    fake_afdb = {
        "data": [
            {"CountryCode": "MAR", "Year": 2023, "Value": 85.3},
        ]
    }
    rows = parse_afdb_data(fake_afdb, "INFR_INDEX", "AIDI Index", "index")
    assert len(rows) == 1
    assert rows[0]["country_iso3"] == "MAR"
    assert rows[0]["value"] == 85.3
    assert rows[0]["source"] == "afdb"
