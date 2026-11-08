#!/usr/bin/env python3
"""Calculate a transparent 90-day estimate from operator-verified price inputs.

No prices, free tiers, credits, or AWS usage are assumed by this script. Rows are
separate billable meters (for example, Lambda requests and GB-seconds are separate).
"""

import argparse
import csv
import json
import sys
from collections import defaultdict
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path


REQUIRED = {
    "service", "sku", "region", "currency", "unit", "unit_price",
    "price_checked_at", "official_url", "free_tier_verified",
    "assumed_free_units", "planned_units_per_month", "peak_units",
    "confidence", "owner",
}


class EstimateInputError(ValueError):
    pass


def _decimal(row: dict, name: str, line: int) -> Decimal:
    try:
        value = Decimal(row[name])
    except (InvalidOperation, KeyError):
        raise EstimateInputError(f"row {line}: {name} must be a decimal number") from None
    if not value.is_finite() or value < 0:
        raise EstimateInputError(f"row {line}: {name} must be finite and non-negative")
    return value


def calculate(
    path: Path,
    credits: dict[str, Decimal] | None = None,
    targets: dict[str, Decimal] | None = None,
) -> dict:
    credits = credits or {}
    targets = {"USD": Decimal("30")} if targets is None else targets
    with path.open(newline="", encoding="utf-8-sig") as file:
        reader = csv.DictReader(file)
        missing = REQUIRED - set(reader.fieldnames or ())
        if missing:
            raise EstimateInputError("missing columns: " + ", ".join(sorted(missing)))
        totals: dict[str, Decimal] = defaultdict(Decimal)
        peak_monthly_totals: dict[str, Decimal] = defaultdict(Decimal)
        details = []
        for line, row in enumerate(reader, start=2):
            if not any((value or "").strip() for value in row.values()):
                continue
            currency = (row["currency"] or "").strip().upper()
            if not currency or not currency.isascii() or not currency.isalpha() or len(currency) != 3:
                raise EstimateInputError(f"row {line}: currency must be a 3-letter code")
            try:
                checked_date = date.fromisoformat(row["price_checked_at"])
            except (ValueError, TypeError):
                raise EstimateInputError(f"row {line}: price_checked_at must be YYYY-MM-DD") from None
            if checked_date > date.today():
                raise EstimateInputError(f"row {line}: price_checked_at cannot be in the future")
            url = (row["official_url"] or "").strip()
            if not url.startswith("https://"):
                raise EstimateInputError(f"row {line}: official_url must use https://")
            free_verified = (row["free_tier_verified"] or "").strip().lower()
            if free_verified not in {"true", "false"}:
                raise EstimateInputError(f"row {line}: free_tier_verified must be true or false")
            unit_price = _decimal(row, "unit_price", line)
            free_units = _decimal(row, "assumed_free_units", line) if free_verified == "true" else Decimal(0)
            monthly_units = _decimal(row, "planned_units_per_month", line)
            peak_units = _decimal(row, "peak_units", line)
            if peak_units < monthly_units:
                raise EstimateInputError(f"row {line}: peak_units cannot be below planned monthly units")
            monthly_billable = max(Decimal(0), monthly_units - free_units)
            gross = monthly_billable * unit_price * 3
            peak_monthly = max(Decimal(0), peak_units - free_units) * unit_price
            totals[currency] += gross
            peak_monthly_totals[currency] += peak_monthly
            price_warnings = []
            if (date.today() - checked_date).days > 90:
                price_warnings.append("RATE_OLDER_THAN_90_DAYS_REVERIFY_BEFORE_USE")
            details.append({
                "service": row["service"].strip(),
                "sku": row["sku"].strip(),
                "region": row["region"].strip(),
                "currency": currency,
                "unit": row["unit"].strip(),
                "monthly_billable_units": str(monthly_billable),
                "gross_90d": str(gross),
                "peak_monthly_gross": str(peak_monthly),
                "free_tier_credit_applied": free_verified == "true",
                "price_checked_at": row["price_checked_at"],
                "official_url": url,
                "confidence": row["confidence"].strip(),
                "owner": row["owner"].strip(),
                "warnings": price_warnings,
            })

    summary = {}
    for currency, gross in sorted(totals.items()):
        eligible_credit = credits.get(currency, Decimal(0))
        if eligible_credit < 0:
            raise EstimateInputError("eligible credits cannot be negative")
        summary[currency] = {
            "gross_90d": str(gross),
            "peak_monthly_gross": str(peak_monthly_totals[currency]),
            "eligible_credits_assumed": str(eligible_credit),
            "net_after_eligible_credits": str(max(Decimal(0), gross - eligible_credit)),
            "design_target_gross_90d": str(targets[currency]) if currency in targets else None,
            "within_design_target": gross <= targets[currency] if currency in targets else None,
        }
    return {
        "estimate_type": "operator_supplied_rate_model_not_aws_quote",
        "months": 3,
        "priced_meters": len(details),
        "currencies": summary,
        "meters": details,
        "limitations": [
            "Rates and usage are operator inputs; validate them in AWS Pricing Calculator.",
            "Free usage is applied only when free_tier_verified=true and repeats per month.",
            "Credits and taxes are separate; no account credit eligibility is inferred.",
            "The default USD 30 target is the plan's management target, not an AWS billing cap.",
            "This estimate does not enforce an AWS billing cap or deploy resources.",
        ],
    }


def parse_credit(value: str) -> tuple[str, Decimal]:
    try:
        currency, amount = value.split("=", 1)
        credit = Decimal(amount)
    except (ValueError, InvalidOperation):
        raise argparse.ArgumentTypeError("credit must be CURRENCY=AMOUNT, e.g. USD=5") from None
    currency = currency.strip().upper()
    if len(currency) != 3 or not currency.isalpha() or not credit.is_finite() or credit < 0:
        raise argparse.ArgumentTypeError("credit must be a non-negative amount and 3-letter currency")
    return currency, credit


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", nargs="?", type=Path,
                        default=Path(__file__).with_name("aws_price_inputs.csv"))
    parser.add_argument("--eligible-credit", action="append", type=parse_credit, default=[],
                        help="verified credit amount, repeatable, e.g. USD=10")
    parser.add_argument("--target", action="append", type=parse_credit, default=None,
                        help="gross design target, repeatable, e.g. USD=30 (default: USD=30)")
    args = parser.parse_args()
    try:
        credit_map = dict(args.eligible_credit)
        target_map = dict(args.target) if args.target is not None else None
        result = calculate(args.csv_file, credit_map, target_map)
    except (OSError, EstimateInputError) as error:
        print(f"estimate error: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
