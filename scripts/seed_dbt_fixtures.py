"""Create small raw Parquet vintages so dbt can run in CI without network.

This is a test fixture generator, not a production ingestion path. It mirrors
the raw-store contract of ingest/ (vintage=YYYY-MM-DD/observations.parquet).
"""

from __future__ import annotations

import argparse
import pathlib

import duckdb

WORLD_BANK_ROWS = [
    # country_iso3, country_name, indicator_code, indicator_name, unit
    ("KEN", "Kenya", "SP.POP.TOTL", "Population, total", "count"),
    ("KEN", "Kenya", "NY.GDP.MKTP.CD", "GDP (current US$)", "US$"),
    ("NGA", "Nigeria", "SP.POP.TOTL", "Population, total", "count"),
    ("NGA", "Nigeria", "NY.GDP.MKTP.CD", "GDP (current US$)", "US$"),
]

IMF_ROWS = [
    # country_iso3, country_name, indicator_code, indicator_name, unit
    ("KEN", "Kenya", "NGDP_RPCH", "Real GDP growth", "%"),
    ("KEN", "Kenya", "PCPIPCH", "Inflation, average consumer prices", "%"),
    ("NGA", "Nigeria", "NGDP_RPCH", "Real GDP growth", "%"),
    ("NGA", "Nigeria", "PCPIPCH", "Inflation, average consumer prices", "%"),
]

YEARS = [2022, 2023, 2024, 2025, 2026]
WORLD_BANK_VINTAGES = ["2026-11-28", "2026-11-29"]
IMF_VINTAGES = ["2026-11-28", "2026-11-29"]


def _write_parquet(connection: duckdb.DuckDBPyConnection, query: str, path: pathlib.Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    target = str(path).replace("\\", "/")
    connection.execute(f"COPY ({query}) TO '{target}' (FORMAT PARQUET)")


def write_world_bank(root: pathlib.Path) -> None:
    connection = duckdb.connect()
    try:
        connection.execute(
            """
            CREATE TABLE wb (
                country_iso3 VARCHAR,
                country_name VARCHAR,
                indicator_code VARCHAR,
                indicator_name VARCHAR,
                year INTEGER,
                value DOUBLE,
                unit VARCHAR,
                obs_status VARCHAR,
                decimal INTEGER
            )
            """
        )
        for vintage_index, vintage in enumerate(WORLD_BANK_VINTAGES):
            connection.execute("DELETE FROM wb")
            for base_index, (iso3, name, code, label, unit) in enumerate(WORLD_BANK_ROWS):
                for year in YEARS:
                    value = 1_000_000.0 * (base_index + 1) + year * 100.0 + vintage_index
                    connection.execute(
                        "INSERT INTO wb VALUES (?, ?, ?, ?, ?, ?, ?, '', 0)",
                        [iso3, name, code, label, year, value, unit],
                    )
            _write_parquet(
                connection,
                "SELECT * FROM wb",
                root / "worldbank" / "wdi" / f"vintage={vintage}" / "observations.parquet",
            )
    finally:
        connection.close()


def write_imf(root: pathlib.Path) -> None:
    connection = duckdb.connect()
    try:
        connection.execute(
            """
            CREATE TABLE imf (
                country_iso3 VARCHAR,
                country_name VARCHAR,
                indicator_code VARCHAR,
                indicator_name VARCHAR,
                year INTEGER,
                value DOUBLE,
                unit VARCHAR,
                frequency VARCHAR,
                is_forecast BOOLEAN,
                source VARCHAR
            )
            """
        )
        for vintage_index, vintage in enumerate(IMF_VINTAGES):
            connection.execute("DELETE FROM imf")
            vintage_year = int(vintage[:4])
            for base_index, (iso3, name, code, label, unit) in enumerate(IMF_ROWS):
                for year in YEARS:
                    value = 1.0 + base_index + (year - 2022) * 0.5 + vintage_index
                    connection.execute(
                        "INSERT INTO imf VALUES (?, ?, ?, ?, ?, ?, ?, 'A', ?, 'imf')",
                        [
                            iso3,
                            name,
                            code,
                            label,
                            year,
                            value,
                            unit,
                            year >= vintage_year,
                        ],
                    )
            _write_parquet(
                connection,
                "SELECT * FROM imf",
                root / "imf" / "weo" / f"vintage={vintage}" / "observations.parquet",
            )
    finally:
        connection.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        default="data/raw",
        help="Raw data root (default: data/raw)",
    )
    args = parser.parse_args()
    root = pathlib.Path(args.output)
    write_world_bank(root)
    write_imf(root)
    print(f"dbt fixtures written under {root.resolve()}")


if __name__ == "__main__":
    main()
