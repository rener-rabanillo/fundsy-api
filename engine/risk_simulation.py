"""Fundsy risk engine: a Monte Carlo simulation of one user's finances, month by month.

Spawned by the API (src/services/riskEngine.service.js): one JSON object on stdin, one JSON object on stdout, exit 0.
Exit 2 with a short reason on stderr when the input is invalid; any other failure exits 1. The engine never touches
the database or the network, and never sees names or record ids: accounts, goals and categories are short keys
("d1", "g2", "c3") that the API maps back.

Deterministic: the same input (seed included) gives byte-identical output with the same NumPy version (pinned in
requirements.txt). Every random array is drawn every month, whether it is used or not, so the order of draws never
depends on the data. Money arrives and leaves as integer minor units; inside, it is float64.

Model, per simulated month (all paths at once):
  1. income: a lognormal draw around the historical mean, cut while an income-loss episode lasts;
  2. spending: a lognormal draw per expense category (+ inflation), plus a random emergency expense;
  3. growth: interest on cash, debts accrue interest, assets get a random return;
  4. spending is paid from cash, then credit; required debt payments (loan amortization, liabilities due, the
     credit card minimum) from cash, then credit; what can't be paid stays owed (arrears);
  5. goals get their contributions from cash not already set aside (goal funding is money earmarked in cash, as in
     the app's money bag); a shortfall eats into goal funds;
  6. the card is paid in full when cash allows, then the optional extra debt payment (avalanche or snowball).
Scheduled transactions are not added on top of history: once posted they are already in the monthly totals.
"""

import json
import math
import sys

import numpy as np

ENGINE_VERSION = "1.0.0"

MAX_SIMULATIONS = 50_000
MAX_HORIZON = 120
MAX_ITEMS = 100
# Amounts this close to zero (minor units) count as paid off / reached.
TOLERANCE = 100.0
HISTOGRAM_BINS = 10
MAX_BUDGET_EVENTS = 5
MIN_EVENT_PROBABILITY = 0.01

# Assumption presets: the app sends a level, the engine owns the numbers.
INCOME_CV_FLOOR = {"stable": 0.05, "variable": 0.20, "freelance": 0.40}
# Monthly chance of losing the income, and how long an episode lasts on average (months).
INCOME_LOSS = {"none": (0.0, 1.0), "low": (0.0025, 3.0), "medium": (0.0075, 4.0), "high": (0.02, 6.0)}
# Emergencies a year.
EMERGENCY_RATE = {"none": 0.0, "rare": 0.5, "occasional": 1.0, "frequent": 2.0}
EMERGENCY_SIGMA = 0.75
# Annual mean return and volatility of off-budget assets, in percent.
ASSET_RETURN = {"none": (0.0, 0.0), "conservative": (3.0, 5.0), "moderate": (6.0, 12.0), "aggressive": (9.0, 20.0)}
CATEGORY_CV_FLOOR = 0.10
CV_CAP = 1.5
CREDIT_MIN_PAYMENT = 0.03
LOW_EMERGENCY_FUND_MONTHS = 3.0


class InputError(Exception):
    pass


# ---------------------------------------------------------------------------------------------------- input checks


def _number(value, name, minimum=None, maximum=None, integer=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise InputError(f"{name} must be a number")
    if integer and int(value) != value:
        raise InputError(f"{name} must be an integer")
    if minimum is not None and value < minimum:
        raise InputError(f"{name} is below {minimum}")
    if maximum is not None and value > maximum:
        raise InputError(f"{name} is above {maximum}")
    return int(value) if integer else float(value)


def _optional_number(value, name, minimum=None, maximum=None, integer=False):
    return None if value is None else _number(value, name, minimum, maximum, integer)


def _choice(value, name, options):
    if value not in options:
        raise InputError(f"{name} must be one of {sorted(options)}")
    return value


def _list(value, name, maximum=MAX_ITEMS):
    if not isinstance(value, list) or len(value) > maximum:
        raise InputError(f"{name} must be a list of at most {maximum}")
    return value


def _key(value, name):
    if not isinstance(value, str) or not 0 < len(value) <= 16:
        raise InputError(f"{name} must be a short key")
    return value


def _history(value, name):
    values = _list(value, name, maximum=60)
    if not values:
        raise InputError(f"{name} must not be empty")
    return [_number(v, name, integer=True) for v in values]


def _month(value, name):
    if not isinstance(value, str) or len(value) != 7 or value[4] != "-":
        raise InputError(f"{name} must be YYYY-MM")
    year, month = int(value[:4]), int(value[5:])
    if not 1 <= month <= 12:
        raise InputError(f"{name} must be YYYY-MM")
    return year, month


def read_input(payload):
    if not isinstance(payload, dict):
        raise InputError("input must be an object")
    # The API puts the version it was built for into its cache key, so a mismatch must not run silently.
    if payload.get("engine_version", ENGINE_VERSION) != ENGINE_VERSION:
        raise InputError(f"engine_version must be {ENGINE_VERSION}")
    seed = payload.get("seed")
    if not isinstance(seed, str) or len(seed) != 16:
        raise InputError("seed must be 16 hex digits")
    try:
        seed_value = int(seed, 16)
    except ValueError as error:
        raise InputError("seed must be 16 hex digits") from error

    a = payload.get("assumptions")
    if not isinstance(a, dict):
        raise InputError("assumptions must be an object")
    income_change = a.get("income_change")
    if income_change is not None:
        if not isinstance(income_change, dict):
            raise InputError("assumptions.income_change must be an object")
        income_change = {
            "month_index": _number(income_change.get("month_index"), "income_change.month_index", 0, MAX_HORIZON, True),
            "percent": _number(income_change.get("percent"), "income_change.percent", -100, 1000),
        }
    assumptions = {
        "income_stability": _choice(a.get("income_stability"), "income_stability", INCOME_CV_FLOOR),
        "income_loss_risk": _choice(a.get("income_loss_risk"), "income_loss_risk", INCOME_LOSS),
        "emergency_frequency": _choice(a.get("emergency_frequency"), "emergency_frequency", EMERGENCY_RATE),
        "emergency_size": _optional_number(a.get("emergency_size"), "emergency_size", 0, integer=True),
        "inflation_rate": _number(a.get("inflation_rate"), "inflation_rate", -10, 100),
        "asset_return": _choice(a.get("asset_return"), "asset_return", ASSET_RETURN),
        "debt_strategy": _choice(a.get("debt_strategy"), "debt_strategy", {"avalanche", "snowball"}),
        "extra_debt_payment": _number(a.get("extra_debt_payment"), "extra_debt_payment", 0, integer=True),
        "goal_surplus_share": _number(a.get("goal_surplus_share"), "goal_surplus_share", 0, 1),
        "credit_card_annual_rate": _number(a.get("credit_card_annual_rate"), "credit_card_annual_rate", 0, 100),
        "income_change": income_change,
    }

    credit = payload.get("credit")
    if not isinstance(credit, dict):
        raise InputError("credit must be an object")

    debts = []
    for i, d in enumerate(_list(payload.get("debts"), "debts")):
        if not isinstance(d, dict):
            raise InputError(f"debts[{i}] must be an object")
        kind = _choice(d.get("kind"), f"debts[{i}].kind", {"loan", "liability"})
        debts.append(
            {
                "key": _key(d.get("key"), f"debts[{i}].key"),
                "kind": kind,
                "owed": _number(d.get("owed"), f"debts[{i}].owed", 0, integer=True),
                "annual_rate": _number(d.get("annual_rate", 0), f"debts[{i}].annual_rate", 0, 100),
                "principal": _optional_number(d.get("principal"), f"debts[{i}].principal", 0, integer=True),
                "term_months": _optional_number(d.get("term_months"), f"debts[{i}].term_months", 1, 1200, True),
                "elapsed_months": _optional_number(d.get("elapsed_months"), f"debts[{i}].elapsed_months", -1200, 1200, True),
                "due_month_index": _optional_number(d.get("due_month_index"), f"debts[{i}].due_month_index", -1200, 1200, True),
            }
        )
        if kind == "loan" and (debts[-1]["principal"] is None or debts[-1]["term_months"] is None or debts[-1]["elapsed_months"] is None):
            raise InputError(f"debts[{i}] needs principal, term_months and elapsed_months")

    categories = []
    for i, c in enumerate(_list(payload.get("categories"), "categories", maximum=200)):
        if not isinstance(c, dict):
            raise InputError(f"categories[{i}] must be an object")
        categories.append(
            {
                "key": _key(c.get("key"), f"categories[{i}].key"),
                "history": _history(c.get("history"), f"categories[{i}].history"),
                "budget": _optional_number(c.get("budget"), f"categories[{i}].budget", 0, integer=True),
            }
        )

    goals = []
    for i, g in enumerate(_list(payload.get("goals"), "goals")):
        if not isinstance(g, dict):
            raise InputError(f"goals[{i}] must be an object")
        goals.append(
            {
                "key": _key(g.get("key"), f"goals[{i}].key"),
                "type": _choice(g.get("type"), f"goals[{i}].type", {"fixed", "variable"}),
                "target": _number(g.get("target"), f"goals[{i}].target", 1, integer=True),
                "funded": _number(g.get("funded"), f"goals[{i}].funded", 0, integer=True),
                "due_month_index": _optional_number(g.get("due_month_index"), f"goals[{i}].due_month_index", -1200, 1200, True),
            }
        )

    return {
        "seed": seed,
        "seed_value": seed_value,
        "simulations": _number(payload.get("simulations"), "simulations", 100, MAX_SIMULATIONS, True),
        "horizon_months": _number(payload.get("horizon_months"), "horizon_months", 1, MAX_HORIZON, True),
        "start_month": _month(payload.get("start_month"), "start_month"),
        "cash": _number(payload.get("cash"), "cash", integer=True),
        "cash_interest_rate": _number(payload.get("cash_interest_rate", 0), "cash_interest_rate", 0, 100),
        "assets": _number(payload.get("assets"), "assets", 0, integer=True),
        "static_net_worth": _number(payload.get("static_net_worth", 0), "static_net_worth", integer=True),
        "credit_owed": _number(credit.get("owed"), "credit.owed", 0, integer=True),
        "credit_limit": _number(credit.get("limit"), "credit.limit", 0, integer=True),
        "income_history": _history(payload.get("income_history"), "income_history"),
        "debts": debts,
        "categories": categories,
        "goals": goals,
        "assumptions": assumptions,
    }


# --------------------------------------------------------------------------------------------------------- helpers


def fit_lognormal(history, cv_floor):
    """(mean, sigma) of a lognormal matched to the history's mean and coefficient of variation, or None."""
    values = np.asarray(history, dtype=np.float64)
    mean = float(values.mean())
    if mean <= 0:
        return None
    sd = float(values.std(ddof=1)) if values.size > 1 else 0.0
    cv = min(max(sd / mean, cv_floor), CV_CAP)
    return mean, math.sqrt(math.log1p(cv * cv))


def lognormal_factor(sigma, z):
    """A multiplier with mean 1: exp(sigma·z − sigma²/2)."""
    return np.exp(sigma * z - 0.5 * sigma * sigma)


def loan_payment(principal, annual_rate, term_months):
    rate = annual_rate / 1200.0
    if rate == 0:
        return principal / term_months
    return principal * rate / (1.0 - (1.0 + rate) ** -term_months)


def month_label(start, offset):
    year, month = start
    total = year * 12 + (month - 1) + offset
    return f"{total // 12:04d}-{total % 12 + 1:02d}"


def to_int(value):
    return int(round(float(value)))


def probability(value):
    return round(float(value), 4)


def percentiles(values, points=(5, 25, 50, 75, 95)):
    result = np.percentile(values, points, method="linear")
    return {f"p{p}": to_int(v) for p, v in zip(points, result)}


def median_month(first_month, mask_any):
    """Median month index among paths where the event happened, when it happened in at least half of them."""
    if mask_any.mean() < 0.5:
        return None
    reached = np.where(first_month >= 0, first_month, np.iinfo(np.int32).max)
    return int(np.percentile(reached, 50, method="lower"))


def nice_width(raw):
    exponent = math.floor(math.log10(raw))
    base = 10.0**exponent
    for step in (1.0, 2.0, 2.5, 5.0, 10.0):
        if step * base >= raw:
            return step * base
    return 10.0 * base


def histogram(values):
    """About HISTOGRAM_BINS bins with round edges over the 1st–99th percentile, most probable first.

    The first and last bins are open-ended (min / max null) when values fall outside the round edges."""
    lo, hi = np.percentile(values, [1, 99], method="linear")
    n = values.size
    if hi - lo < 1.0:
        return [{"min": to_int(values.min()), "max": to_int(values.max()), "probability": 1.0}]
    width = nice_width((hi - lo) / HISTOGRAM_BINS)
    start = math.floor(lo / width) * width
    count = max(1, math.ceil((hi - start) / width))
    edges = [start + i * width for i in range(count + 1)]
    index = np.clip(np.floor((values - start) / width).astype(np.int64), 0, count - 1)
    counts = np.bincount(index, minlength=count)
    below, above = bool((values < start).any()), bool((values >= edges[-1]).any())
    bins = []
    for i in range(count):
        if counts[i] == 0:
            continue
        bins.append(
            {
                "min": None if (i == 0 and below) else to_int(edges[i]),
                "max": None if (i == count - 1 and above) else to_int(edges[i + 1]),
                "probability": probability(counts[i] / n),
                "order": i,
            }
        )
    bins.sort(key=lambda b: (-b["probability"], b["order"]))
    return bins


def likelihood_level(p):
    if p < 0.10:
        return 1
    if p < 0.30:
        return 2
    if p < 0.50:
        return 3
    if p < 0.75:
        return 4
    return 5


def impact_level(amount, scale):
    ratio = amount / scale
    if ratio < 0.25:
        return 1
    if ratio < 0.5:
        return 2
    if ratio < 1.0:
        return 3
    if ratio < 3.0:
        return 4
    return 5


def score_level(score):
    if score <= 4:
        return "low"
    if score <= 9:
        return "moderate"
    if score <= 16:
        return "high"
    return "critical"


def overall_level(score):
    if score < 25:
        return "low"
    if score < 50:
        return "moderate"
    if score < 75:
        return "high"
    return "critical"


# ------------------------------------------------------------------------------------------------------ simulation


def run(payload):
    data = read_input(payload)
    a = data["assumptions"]
    n = data["simulations"]
    horizon = data["horizon_months"]
    rng = np.random.Generator(np.random.PCG64(data["seed_value"]))

    # Income
    income_fit = fit_lognormal(data["income_history"], INCOME_CV_FLOOR[a["income_stability"]])
    income_mean, income_sigma = income_fit if income_fit else (0.0, 0.0)
    loss_probability, loss_months = INCOME_LOSS[a["income_loss_risk"]]
    recover_probability = 1.0 / loss_months

    # Spending
    categories = data["categories"]
    fits = [fit_lognormal(c["history"], CATEGORY_CV_FLOOR) for c in categories]
    cat_mean = np.array([f[0] if f else 0.0 for f in fits])
    cat_sigma = np.array([f[1] if f else 0.0 for f in fits])
    cat_budget = np.array([c["budget"] if c["budget"] else 0.0 for c in categories])
    has_budget = cat_budget > 0
    avg_expenses = float(cat_mean.sum())
    emergency_probability = EMERGENCY_RATE[a["emergency_frequency"]] / 12.0
    emergency_mean = float(a["emergency_size"]) if a["emergency_size"] is not None else avg_expenses
    inflation = 1.0 + a["inflation_rate"] / 100.0

    # Growth
    asset_mu, asset_vol = (v / 100.0 for v in ASSET_RETURN[a["asset_return"]])
    asset_mu_m, asset_vol_m = asset_mu / 12.0, asset_vol / math.sqrt(12.0)
    cash_rate_m = data["cash_interest_rate"] / 1200.0
    credit_rate_m = a["credit_card_annual_rate"] / 1200.0

    # Debts (loans and liabilities; the credit cards are one pooled balance)
    debts = data["debts"]
    d_count = len(debts)
    d_owed0 = np.array([d["owed"] for d in debts], dtype=np.float64)
    d_rate_m = np.array([d["annual_rate"] / 1200.0 for d in debts])
    d_payment = np.array([loan_payment(d["principal"], d["annual_rate"], d["term_months"]) if d["kind"] == "loan" else 0.0 for d in debts])
    # Month index of the last scheduled payment (loans) or the due date (liabilities); None = no deadline.
    d_due = []
    for d in debts:
        if d["kind"] == "loan":
            d_due.append(d["term_months"] - d["elapsed_months"] - 1)
        else:
            d_due.append(d["due_month_index"])
    d_is_loan = np.array([d["kind"] == "loan" for d in debts], dtype=bool)
    d_due_arr = np.array([due if due is not None else 10**6 for due in d_due])

    # Goals, in priority order
    goals = data["goals"]
    g_count = len(goals)
    g_target = np.array([g["target"] for g in goals], dtype=np.float64)
    g_due = [g["due_month_index"] if g["type"] == "fixed" else None for g in goals]

    # State, one value (or row) per path
    cash = np.full(n, float(data["cash"]))
    assets = np.full(n, float(data["assets"]))
    credit_owed = np.full(n, float(data["credit_owed"]))
    credit_limit = float(max(data["credit_limit"], data["credit_owed"]))
    owed = np.tile(d_owed0, (n, 1))
    goal_funded = np.tile(np.array([g["funded"] for g in goals], dtype=np.float64), (n, 1))
    employed = np.ones(n, dtype=bool)

    # Records
    net_worth = np.empty((horizon, n))
    credit_drawn_total = np.zeros(n)
    peak_unpaid = np.zeros(n)
    shortfall_months = np.zeros(n, dtype=np.int32)
    first_shortfall = np.full(n, -1, dtype=np.int32)
    income_lost = np.zeros(n)
    cat_over_count = np.zeros(len(categories))
    cat_over_amount = np.zeros(len(categories))
    debt_paid_month = np.full((n, d_count), -1, dtype=np.int32)
    owed_at_due = np.full((n, d_count), np.nan)
    goal_reached_month = np.full((n, g_count), -1, dtype=np.int32)
    funded_at_due = np.full((n, g_count), np.nan)
    static = float(data["static_net_worth"])

    change = a["income_change"]
    for t in range(horizon):
        # Every draw happens every month, in this order, so the random stream never depends on the data.
        u_employment = rng.random(n)
        z_income = rng.standard_normal(n)
        z_spending = rng.standard_normal((n, len(categories)))
        u_emergency = rng.random(n)
        z_emergency = rng.standard_normal(n)
        z_assets = rng.standard_normal(n)

        price = inflation ** ((t + 1) / 12.0)

        # 1. Income
        employed = np.where(employed, u_employment >= loss_probability, u_employment < recover_probability)
        factor = 1.0 + (change["percent"] / 100.0 if change and t >= change["month_index"] else 0.0)
        potential = income_mean * factor * lognormal_factor(income_sigma, z_income)
        income = np.where(employed, potential, 0.0)
        income_lost += potential - income

        # 2. Spending
        spending = cat_mean * price * lognormal_factor(cat_sigma, z_spending) if categories else np.zeros((n, 0))
        if has_budget.any():
            excess = np.where(has_budget, spending - cat_budget, 0.0)
            over = excess > 0
            cat_over_count += over.sum(axis=0)
            cat_over_amount += np.where(over, excess, 0.0).sum(axis=0)
        emergency = np.where(u_emergency < emergency_probability, emergency_mean * price * lognormal_factor(EMERGENCY_SIGMA, z_emergency), 0.0)
        expenses = spending.sum(axis=1) + emergency

        # 3. Growth and interest
        cash = cash + np.where(cash > 0, cash * cash_rate_m, 0.0)
        assets = np.maximum(assets * (1.0 + asset_mu_m + asset_vol_m * z_assets), 0.0)
        owed = owed * (1.0 + d_rate_m)
        credit_owed = credit_owed * (1.0 + credit_rate_m)

        # 4. Spending, then required payments
        cash = cash + income - expenses
        available = np.maximum(credit_limit - credit_owed, 0.0)
        draw = np.minimum(np.maximum(-cash, 0.0), available)
        credit_owed += draw
        cash += draw
        available -= draw

        if d_count:
            scheduled = np.where(d_is_loan, np.minimum(owed, d_payment), 0.0)
            past_due = t >= d_due_arr
            due = np.where(past_due, owed, scheduled)
        else:
            due = np.zeros((n, 0))
        required = due.sum(axis=1)
        capacity = np.maximum(cash, 0.0) + available
        share = np.where(required > 0, np.minimum(1.0, capacity / np.where(required > 0, required, 1.0)), 1.0)
        paid = required * share
        from_cash = np.minimum(paid, np.maximum(cash, 0.0))
        draw2 = paid - from_cash
        cash -= from_cash
        credit_owed += draw2
        owed = owed - due * share[:, None]
        unpaid_debts = required - paid

        card_minimum = credit_owed * CREDIT_MIN_PAYMENT
        card_paid = np.minimum(card_minimum, np.maximum(cash, 0.0))
        cash -= card_paid
        credit_owed -= card_paid

        unpaid = unpaid_debts + (card_minimum - card_paid) + np.maximum(-cash, 0.0)
        short = (draw + draw2 > 0.5) | (unpaid > 0.5)
        shortfall_months += short
        first_shortfall = np.where((first_shortfall < 0) & short, t, first_shortfall)
        credit_drawn_total += draw + draw2
        peak_unpaid = np.maximum(peak_unpaid, unpaid)

        # 5. A shortfall dips into goal funds (they are earmarked cash), lowest priority first
        if g_count:
            excess = np.maximum(goal_funded.sum(axis=1) - np.maximum(cash, 0.0), 0.0)
            for j in range(g_count - 1, -1, -1):
                cut = np.minimum(goal_funded[:, j], excess)
                goal_funded[:, j] -= cut
                excess -= cut

        # 6. Pay the card in full when possible, then goals, then the extra debt payment
        free = np.maximum(cash - (goal_funded.sum(axis=1) if g_count else 0.0), 0.0)
        card_rest = np.minimum(credit_owed, free)
        cash -= card_rest
        credit_owed -= card_rest
        free -= card_rest

        # Fixed goals keep their pace (the gap spread over the months left, so a missed month is caught up later).
        surplus = np.maximum(income - expenses - required, 0.0)
        for j in range(g_count):
            if g_due[j] is None:
                continue
            need = np.maximum(g_target[j] - goal_funded[:, j], 0.0)
            contribution = np.minimum(need / max(g_due[j] - t + 1, 1), free)
            goal_funded[:, j] += contribution
            free -= contribution
            surplus -= contribution

        if d_count and a["extra_debt_payment"] > 0:
            extra = np.minimum(float(a["extra_debt_payment"]), free)
            open_debt = owed > TOLERANCE
            if a["debt_strategy"] == "avalanche":
                # Highest rate first; between equal rates, the larger balance.
                rank = np.where(open_debt, d_rate_m[None, :] * 1e6 - owed * 1e-12, -np.inf)
            else:
                rank = np.where(open_debt, -owed, -np.inf)
            target = rank.argmax(axis=1)
            rows = np.arange(n)
            payment = np.where(open_debt[rows, target], np.minimum(extra, owed[rows, target]), 0.0)
            owed[rows, target] -= payment
            cash -= payment
            free -= payment
            surplus -= payment

        # Variable goals share what is left of this month's surplus; the rest stays unassigned as a buffer.
        variable_pool = np.minimum(np.maximum(surplus, 0.0) * a["goal_surplus_share"], free)
        for j in range(g_count):
            if g_due[j] is None:
                need = np.maximum(g_target[j] - goal_funded[:, j], 0.0)
                contribution = np.minimum(need, variable_pool)
                goal_funded[:, j] += contribution
                variable_pool -= contribution
                free -= contribution
            reached = goal_funded[:, j] >= g_target[j] - TOLERANCE
            goal_reached_month[:, j] = np.where((goal_reached_month[:, j] < 0) & reached, t, goal_reached_month[:, j])
            if g_due[j] == t:
                funded_at_due[:, j] = goal_funded[:, j]

        if d_count:
            cleared = owed <= TOLERANCE
            debt_paid_month = np.where((debt_paid_month < 0) & cleared, t, debt_paid_month)
            for j, due_index in enumerate(d_due):
                if due_index == t:
                    owed_at_due[:, j] = owed[:, j]

        net_worth[t] = cash + assets - credit_owed - (owed.sum(axis=1) if d_count else 0.0) + static

    return summarize(data, locals())


# --------------------------------------------------------------------------------------------------------- results


def summarize(data, s):
    n = data["simulations"]
    horizon = data["horizon_months"]
    start = data["start_month"]
    a = data["assumptions"]
    final = s["net_worth"][-1]
    debts, goals, categories = data["debts"], data["goals"], data["categories"]

    avg_income = float(s["income_mean"])
    avg_expenses = float(s["avg_expenses"])
    scale = avg_income if avg_income > 0 else (avg_expenses if avg_expenses > 0 else 1.0)
    current_net_worth = (
        data["cash"] + data["assets"] - data["credit_owed"] - sum(d["owed"] for d in debts) + data["static_net_worth"]
    )
    monthly_debt_payments = float(s["d_payment"].sum()) + data["credit_owed"] * CREDIT_MIN_PAYMENT
    total_debt = data["credit_owed"] + sum(d["owed"] for d in debts)

    indicators = {
        "avg_monthly_income": to_int(avg_income),
        "avg_monthly_expenses": to_int(avg_expenses),
        "liquid_cash": data["cash"],
        "total_debt": total_debt,
        "monthly_debt_payments": to_int(monthly_debt_payments),
        "emergency_fund_months": round(max(data["cash"], 0) / avg_expenses, 1) if avg_expenses > 0 else None,
        "debt_to_income_ratio": round(monthly_debt_payments / avg_income, 4) if avg_income > 0 else None,
        "savings_rate": round((avg_income - avg_expenses) / avg_income, 4) if avg_income > 0 else None,
    }

    monthly = []
    for t in range(horizon):
        p10, p50, p90 = np.percentile(s["net_worth"][t], [10, 50, 90], method="linear")
        monthly.append({"month": month_label(start, t), "p10": to_int(p10), "p50": to_int(p50), "p90": to_int(p90)})

    net_worth = {
        "current": current_net_worth,
        "mean": to_int(final.mean()),
        "percentiles": percentiles(final),
        "probability_increase": probability((final > current_net_worth).mean()),
        "distribution": histogram(final),
        "monthly": monthly,
    }

    had_shortfall = s["shortfall_months"] > 0
    had_unpaid = s["peak_unpaid"] > 0.5
    first = s["first_shortfall"]
    liquidity = {
        "probability_shortfall": probability(had_shortfall.mean()),
        "expected_shortfall_months": round(float(s["shortfall_months"].mean()), 2),
        "median_first_shortfall_month": (lambda m: None if m is None else month_label(start, m))(median_month(first, had_shortfall)),
        "probability_unpaid_obligations": probability(had_unpaid.mean()),
        "cash_percentiles": percentiles(s["cash"]),
    }

    events = []

    def add_event(event_id, kind, subject, p, impact_amount):
        if p < MIN_EVENT_PROBABILITY:
            return
        likelihood = likelihood_level(p)
        impact = impact_level(impact_amount, scale)
        score = likelihood * impact
        events.append(
            {
                "event_id": event_id,
                "kind": kind,
                "subject_key": subject,
                "probability": probability(p),
                "impact_amount": to_int(impact_amount),
                "likelihood": likelihood,
                "impact": impact,
                "score": score,
                "level": score_level(score),
            }
        )

    def conditional_mean(values, mask):
        return float(values[mask].mean()) if mask.any() else 0.0

    shortfall_size = s["credit_drawn_total"] + s["peak_unpaid"]
    add_event("cash_shortfall", "cash_shortfall", None, had_shortfall.mean(), conditional_mean(shortfall_size, had_shortfall))
    add_event("unpaid_obligations", "unpaid_obligations", None, had_unpaid.mean(), conditional_mean(s["peak_unpaid"], had_unpaid))
    decline = final < current_net_worth
    add_event("net_worth_decline", "net_worth_decline", None, decline.mean(), conditional_mean(current_net_worth - final, decline))
    if avg_expenses > 0:
        target = LOW_EMERGENCY_FUND_MONTHS * avg_expenses
        low = s["cash"] < target
        add_event("low_emergency_fund", "low_emergency_fund", None, low.mean(), conditional_mean(target - s["cash"], low))
    lost = s["income_lost"] > 0.5
    add_event("income_loss", "income_loss", None, lost.mean(), conditional_mean(s["income_lost"], lost))

    debt_results = []
    for j, d in enumerate(debts):
        due_index = s["d_due"][j]
        paid_month = s["debt_paid_month"][:, j]
        paid_any = paid_month >= 0
        result = {
            "key": d["key"],
            "kind": d["kind"],
            "owed": d["owed"],
            "monthly_payment": to_int(s["d_payment"][j]),
            "due_month": None if due_index is None else month_label(start, due_index),
            "probability_paid_off": probability(paid_any.mean()),
            "median_payoff_month": (lambda m: None if m is None else month_label(start, m))(median_month(paid_month, paid_any)),
            "probability_on_time": None,
            "probability_on_track": None,
        }
        if d["owed"] > TOLERANCE and due_index is not None and due_index < horizon:
            at_due = s["owed_at_due"][:, j] if due_index >= 0 else s["owed"][:, j]
            late = at_due > TOLERANCE
            result["probability_on_time"] = probability(1.0 - late.mean())
            add_event(f"debt_overdue:{d['key']}", "debt_overdue", d["key"], late.mean(), conditional_mean(at_due, late))
        elif d["kind"] == "loan" and d["owed"] > TOLERANCE:
            # Off track = more owed at the horizon than paying exactly on schedule would leave.
            r = float(s["d_rate_m"][j])
            pmt = float(s["d_payment"][j])
            growth = (1.0 + r) ** horizon
            schedule = d["owed"] * growth - (pmt * (growth - 1.0) / r if r > 0 else pmt * horizon)
            schedule = max(schedule, 0.0)
            behind = s["owed"][:, j] > schedule + max(TOLERANCE, 0.005 * d["owed"])
            result["probability_on_track"] = probability(1.0 - behind.mean())
            add_event(f"debt_overdue:{d['key']}", "debt_off_track", d["key"], behind.mean(), conditional_mean(s["owed"][:, j] - schedule, behind))
        debt_results.append(result)

    goal_results = []
    for j, g in enumerate(goals):
        due_index = s["g_due"][j]
        reached_month = s["goal_reached_month"][:, j]
        reached_any = reached_month >= 0
        result = {
            "key": g["key"],
            "type": g["type"],
            "target": g["target"],
            "funded": g["funded"],
            "due_month": None if due_index is None else month_label(start, due_index),
            "probability_reached_in_horizon": probability(reached_any.mean()),
            "median_reached_month": (lambda m: None if m is None else month_label(start, m))(median_month(reached_month, reached_any)),
            "probability_on_time": None,
            "expected_gap": to_int(np.maximum(g["target"] - s["goal_funded"][:, j], 0.0).mean()),
        }
        if due_index is not None and due_index < horizon:
            at_due = s["funded_at_due"][:, j] if due_index >= 0 else s["goal_funded"][:, j]
            missed = at_due < g["target"] - TOLERANCE
            result["probability_on_time"] = probability(1.0 - missed.mean())
            add_event(f"goal_missed:{g['key']}", "goal_missed", g["key"], missed.mean(), conditional_mean(g["target"] - at_due, missed))
        elif due_index is not None:
            # Due after the horizon: on track = at least the share of the remaining gap a steady pace would close.
            months_to_due = due_index + 1
            expected = g["funded"] + (g["target"] - g["funded"]) * min(horizon / months_to_due, 1.0)
            behind = s["goal_funded"][:, j] < expected - TOLERANCE
            result["probability_on_time"] = probability(1.0 - behind.mean())
            add_event(f"goal_missed:{g['key']}", "goal_off_track", g["key"], behind.mean(), conditional_mean(expected - s["goal_funded"][:, j], behind))
        goal_results.append(result)

    budget_results = []
    budget_events = []
    for j, c in enumerate(categories):
        if not c["budget"]:
            continue
        months = n * horizon
        p = s["cat_over_count"][j] / months
        mean_excess = s["cat_over_amount"][j] / s["cat_over_count"][j] if s["cat_over_count"][j] else 0.0
        budget_results.append(
            {
                "key": c["key"],
                "budget": c["budget"],
                "mean_spending": to_int(s["cat_mean"][j]),
                "probability_overrun": probability(p),
                "mean_overrun": to_int(mean_excess),
            }
        )
        budget_events.append((c["key"], p, mean_excess))
    before = len(events)
    for key, p, excess in budget_events:
        add_event(f"budget_overrun:{key}", "budget_overrun", key, p, excess)
    budget_added = sorted(events[before:], key=lambda e: (-e["score"], -e["probability"], e["event_id"]))
    events = events[:before] + budget_added[:MAX_BUDGET_EVENTS]

    events.sort(key=lambda e: (-e["score"], -e["probability"], e["event_id"]))
    if events:
        scores = [e["score"] for e in events]
        top = scores[:3]
        overall_score = round(100 * (0.6 * scores[0] / 25 + 0.4 * (sum(top) / len(top)) / 25))
    else:
        overall_score = 0

    return {
        "engine_version": ENGINE_VERSION,
        "seed": data["seed"],
        "simulations": n,
        "horizon_months": horizon,
        "start_month": month_label(start, 0),
        "end_month": month_label(start, horizon - 1),
        "assumptions": a,
        "overall": {"score": overall_score, "level": overall_level(overall_score)},
        "indicators": indicators,
        "net_worth": net_worth,
        "liquidity": liquidity,
        "debts": debt_results,
        "goals": goal_results,
        "budgets": budget_results,
        "risks": events,
    }


def main():
    try:
        payload = json.load(sys.stdin)
        result = run(payload)
    except InputError as error:
        sys.stderr.write(f"invalid input: {error}\n")
        return 2
    except json.JSONDecodeError:
        sys.stderr.write("invalid input: not JSON\n")
        return 2
    sys.stdout.write(json.dumps(result, separators=(",", ":"), sort_keys=True, allow_nan=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
