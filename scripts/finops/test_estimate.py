import csv
import importlib.util
import tempfile
import unittest
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

MODULE_PATH = Path(__file__).with_name("estimate.py")
SPEC = importlib.util.spec_from_file_location("estimate", MODULE_PATH)
estimate = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(estimate)


HEADERS = [
    "service", "sku", "region", "currency", "unit", "unit_price", "price_checked_at",
    "official_url", "free_tier_verified", "assumed_free_units", "planned_units_per_month",
    "peak_units", "confidence", "owner",
]


def row(**overrides):
    base = dict(service="Lambda", sku="requests", region="ap-southeast-1", currency="USD",
                unit="request", unit_price="0.01", price_checked_at="2026-11-08",
                official_url="https://aws.amazon.com/lambda/pricing/", free_tier_verified="false",
                assumed_free_units="100", planned_units_per_month="1000", peak_units="1200",
                confidence="medium", owner="operator")
    base.update(overrides)
    return base


class EstimateTests(unittest.TestCase):
    def input_file(self, rows):
        temp = tempfile.NamedTemporaryFile(mode="w", newline="", encoding="utf-8", delete=False)
        writer = csv.DictWriter(temp, fieldnames=HEADERS)
        writer.writeheader()
        writer.writerows(rows)
        temp.close()
        self.addCleanup(Path(temp.name).unlink, missing_ok=True)
        return Path(temp.name)

    def test_verified_monthly_allowance_applies_each_of_three_months(self):
        result = estimate.calculate(self.input_file([row(free_tier_verified="true")]))
        # (1,000 planned - 100 verified monthly free units) * $0.01 * 3
        self.assertEqual("27.00", result["currencies"]["USD"]["gross_90d"])
        self.assertEqual("11.00", result["currencies"]["USD"]["peak_monthly_gross"])
        self.assertTrue(result["currencies"]["USD"]["within_design_target"])

    def test_unverified_free_tier_is_never_subtracted(self):
        result = estimate.calculate(self.input_file([row(free_tier_verified="false")]))
        self.assertEqual("30.00", result["currencies"]["USD"]["gross_90d"])

    def test_credits_only_reduce_net_and_never_change_gross(self):
        result = estimate.calculate(self.input_file([row()]), {"USD": Decimal("40")})
        self.assertEqual("30.00", result["currencies"]["USD"]["gross_90d"])
        self.assertEqual("0", result["currencies"]["USD"]["net_after_eligible_credits"])

    def test_design_target_flags_overrun_using_gross_before_credits(self):
        result = estimate.calculate(self.input_file([row(planned_units_per_month="1100", peak_units="1300")]),
                                    {"USD": Decimal("100")})
        self.assertEqual("33.00", result["currencies"]["USD"]["gross_90d"])
        self.assertFalse(result["currencies"]["USD"]["within_design_target"])

    def test_negative_rates_and_malformed_price_dates_are_rejected(self):
        with self.assertRaises(estimate.EstimateInputError):
            estimate.calculate(self.input_file([row(unit_price="-0.1")]))
        with self.assertRaises(estimate.EstimateInputError):
            estimate.calculate(self.input_file([row(price_checked_at="not-a-date")]))

    def test_peak_must_cover_planned_monthly_units(self):
        with self.assertRaises(estimate.EstimateInputError):
            estimate.calculate(self.input_file([row(peak_units="1")]))

    def test_old_prices_are_flagged_and_future_dates_rejected(self):
        old_date = (date.today() - timedelta(days=120)).isoformat()
        result = estimate.calculate(self.input_file([row(price_checked_at=old_date)]))
        self.assertIn("RATE_OLDER_THAN_90_DAYS_REVERIFY_BEFORE_USE", result["meters"][0]["warnings"])
        future = (date.today() + timedelta(days=1)).isoformat()
        with self.assertRaises(estimate.EstimateInputError):
            estimate.calculate(self.input_file([row(price_checked_at=future)]))

    def test_empty_input_does_not_invent_a_price_or_estimate(self):
        path = self.input_file([])
        result = estimate.calculate(path)
        self.assertEqual(0, result["priced_meters"])
        self.assertEqual({}, result["currencies"])

    def test_current_singapore_model_is_explicit_and_under_design_target(self):
        path = Path(__file__).with_name("aws_price_inputs.csv")
        result = estimate.calculate(path)
        self.assertEqual("operator_supplied_rate_model_not_aws_quote", result["estimate_type"])
        self.assertEqual(8, result["priced_meters"])
        self.assertLess(
            abs(Decimal(result["currencies"]["USD"]["gross_90d"]) - Decimal("1.039175625")),
            Decimal("0.000000000001"),
        )
        self.assertTrue(result["currencies"]["USD"]["within_design_target"])
        self.assertTrue(all(not meter["free_tier_credit_applied"] for meter in result["meters"]))
        self.assertTrue(all(meter["region"] == "ap-southeast-1" for meter in result["meters"]))


if __name__ == "__main__":
    unittest.main()
