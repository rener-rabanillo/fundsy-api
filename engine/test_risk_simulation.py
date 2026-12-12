"""Tests for the risk engine. Run from fundsy-api/: python -m unittest discover -s engine"""

import copy
import json
import pathlib
import subprocess
import sys
import unittest

import risk_simulation as engine

HERE = pathlib.Path(__file__).parent
SAMPLE = json.loads((HERE / "fixtures" / "sample_input.json").read_text(encoding="utf-8"))


def sample(**changes):
    payload = copy.deepcopy(SAMPLE)
    payload["simulations"] = 2000
    payload.update(changes)
    return payload


def run_process(payload):
    return subprocess.run(
        [sys.executable, "-B", str(HERE / "risk_simulation.py")],
        input=json.dumps(payload).encode(),
        capture_output=True,
        check=False,
    )


class Determinism(unittest.TestCase):
    def test_same_input_gives_identical_bytes(self):
        first, second = run_process(sample()), run_process(sample())
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(first.stdout, second.stdout)

    def test_another_seed_gives_other_draws(self):
        a = engine.run(sample())
        b = engine.run(sample(seed="0000000000000001"))
        self.assertNotEqual(a["net_worth"]["percentiles"], b["net_worth"]["percentiles"])


class Results(unittest.TestCase):
    def setUp(self):
        self.result = engine.run(sample())

    def test_current_net_worth_is_the_sum_of_balances(self):
        # cash + assets − card − loan − liability
        self.assertEqual(self.result["net_worth"]["current"], 9000000 + 5000000 - 1500000 - 30000000 - 2000000)

    def test_distribution_is_sorted_and_sums_to_one(self):
        bins = self.result["net_worth"]["distribution"]
        probabilities = [b["probability"] for b in bins]
        self.assertEqual(probabilities, sorted(probabilities, reverse=True))
        self.assertAlmostEqual(sum(probabilities), 1.0, places=2)

    def test_risk_scores_are_probability_level_times_impact_level(self):
        for risk in self.result["risks"]:
            self.assertEqual(risk["score"], risk["likelihood"] * risk["impact"])
            self.assertTrue(1 <= risk["score"] <= 25)
        scores = [r["score"] for r in self.result["risks"]]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_overall_score_is_bounded(self):
        self.assertTrue(0 <= self.result["overall"]["score"] <= 100)

    def test_loan_is_on_track_when_paid_with_room_to_spare(self):
        loan = next(d for d in self.result["debts"] if d["key"] == "d1")
        self.assertGreater(loan["probability_on_track"], 0.9)


class Scenarios(unittest.TestCase):
    def test_no_debt_no_goals_no_risk_of_debt_or_goals(self):
        result = engine.run(sample(debts=[], goals=[], credit={"owed": 0, "limit": 0}))
        kinds = {r["kind"] for r in result["risks"]}
        self.assertFalse(kinds & {"debt_overdue", "debt_off_track", "goal_missed", "goal_off_track"})
        self.assertEqual(result["indicators"]["total_debt"], 0)

    def test_spending_above_income_is_high_risk(self):
        payload = sample(income_history=[1000000, 1000000, 1000000], cash=0)
        result = engine.run(payload)
        self.assertGreater(result["liquidity"]["probability_shortfall"], 0.9)
        self.assertIn(result["overall"]["level"], {"high", "critical"})

    def test_comfortable_finances_are_low_risk(self):
        payload = sample(
            debts=[],
            goals=[],
            credit={"owed": 0, "limit": 0},
            cash=60000000,
            assumptions={**SAMPLE["assumptions"], "income_loss_risk": "none", "emergency_frequency": "none"},
        )
        result = engine.run(payload)
        self.assertEqual(result["overall"]["level"], "low")

    def test_invalid_input_exits_2(self):
        completed = run_process(sample(seed="nope"))
        self.assertEqual(completed.returncode, 2)
        self.assertIn(b"seed", completed.stderr)


if __name__ == "__main__":
    unittest.main()
