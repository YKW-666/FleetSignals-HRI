"""Two-sided paired tests. Scenario inputs are assumptions, never estimated from the fixture."""

import json, argparse, math
from functools import lru_cache
import numpy as np
from scipy.stats import binom
from records import ROOT, require


@lru_cache(maxsize=128)
def subset_counts(weights):
    counts = [1]
    for w in weights:
        old = counts
        counts = old + [0] * w
        for i, c in enumerate(old):
            counts[i + w] += c
    return counts


def signed_power(n, shift, alpha, reps, rng):
    counts = subset_counts(tuple(range(1, n + 1)))
    tail = np.cumsum(np.asarray(counts, dtype=float)) / 2.0**n
    crit = np.flatnonzero(2 * tail <= alpha)
    if not len(crit):
        return 0.0
    x = rng.normal(shift, 1, (reps, n))
    order = np.argsort(abs(x), axis=1)
    w = (np.take_along_axis(x, order, axis=1) > 0) @ np.arange(1, n + 1)
    return float(np.mean(np.minimum(w, n * (n + 1) // 2 - w) <= crit[-1]))


@lru_cache(maxsize=32)
def thresholds(limit, alpha):
    crit = []
    for m in range(limit + 1):
        k = np.arange(m + 1)
        critical = k[2 * binom.cdf(k, m, 0.5) <= alpha]
        crit.append(int(critical[-1]) if len(critical) else -1)
    return np.array(crit)


def binary_power(n, p10, p01, alpha):
    q = p10 + p01
    if q == 0:
        return 0.0
    m = np.arange(n + 1)
    k = thresholds(max(128, n), alpha)[: n + 1]
    reject = binom.cdf(k, m, p10 / q) + binom.cdf(k, m, p01 / q)
    return float(binom.pmf(m, n, q) @ reject)


def estimate(
    shift=0.5,
    p10=0.25,
    p01=0.05,
    alpha=0.05,
    target=0.8,
    reps=10000,
    limit=100,
    seed=1812,
):
    require(
        0 < alpha < 1
        and 0 < target < 1
        and min(p10, p01) >= 0
        and p10 + p01 <= 1
        and math.isfinite(shift)
        and reps >= 1000
        and 36 <= limit <= 200,
        "invalid planning assumptions",
    )
    rows = []
    for n in range(4, limit + 1, 4):
        rng = np.random.default_rng(seed + n)
        rows.append(
            dict(
                n=n,
                wilcoxon=signed_power(n, shift, alpha, reps, rng),
                mcnemar=binary_power(n, p10, p01, alpha),
            )
        )
    return dict(
        source="planning assumptions",
        real_participants=0,
        alpha=alpha,
        target=target,
        paired_normal_shift_sd=shift,
        p10=p10,
        p01=p01,
        reps=reps,
        seed=seed,
        max_mc_se=0.5 / math.sqrt(reps),
        first_grid_n={
            key: next((r["n"] for r in rows if r[key] >= target), None)
            for key in ("wilcoxon", "mcnemar")
        },
        grid=rows,
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    for key, value in [
        ("shift", 0.5),
        ("p10", 0.25),
        ("p01", 0.05),
        ("alpha", 0.05),
        ("target", 0.8),
        ("reps", 10000),
        ("limit", 100),
        ("seed", 1812),
    ]:
        ap.add_argument("--" + key, type=type(value), default=value)
    report = estimate(**vars(ap.parse_args()))
    out = ROOT / "output"
    out.mkdir(exist_ok=True)
    (out / "power.json").write_text(json.dumps(report, indent=2))
    print(report["first_grid_n"], [r for r in report["grid"] if 24 <= r["n"] <= 36])
