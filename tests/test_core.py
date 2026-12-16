"""Runtime checks stay live under -O. Tests never touch the source projects."""

import ast, sys, subprocess, json, hashlib
from pathlib import Path
from collections import Counter, defaultdict
import numpy as np
from scipy.stats import wilcoxon as reference
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from records import require, read, plans
from synthetic import generate
from analyze import wilcoxon, mcnemar, analyze
from optimize import emit
from power import binary_power, signed_power


def run_node(*args):
    return json.loads(subprocess.check_output(["node", *args], cwd=ROOT))


def test_optimizer_and_machine():
    require((ROOT / "web/code.js").read_text() == emit(), "regenerate codebook")
    r = run_node("scripts/verify.cjs")
    require(
        r["frames"] == 68355 and r["preemptions"] == 4503 and r["observed"] == 29,
        "coverage",
    )
    require(
        all(not v["pairs"] and v["min"] >= 1 for v in r["current"].values()),
        "projection collision",
    )
    require(r["current"]["middle_eight"]["min"] >= 2, "middle margin")


def test_addresses_and_motion():
    book = run_node(
        "-e", "require('./web/code.js');console.log(JSON.stringify(CODE.frames))"
    )
    for s, seq in book.items():
        others = set().union(
            *(set(row) for name, rows in book.items() if name != s for row in rows)
        )
        unique = set.intersection(*map(set, seq)) - others
        require(len(unique) >= 3, "dedicated address")
        for f in seq:
            require(
                len(set(f)) == 6
                and all(sum(i <= x < i + 8 for x in f) == 2 for i in (0, 8, 16)),
                "six lamps",
            )
    for s, direction in [("request", -1), ("yield", 1)]:
        widths = [sum(abs(x - 11.5) for x in f if x < 8 or x >= 16) for f in book[s]]
        require(np.all(np.diff(widths) * direction > 0), s)
    require(
        len(book["blocked"]) == 1
        and np.all(np.diff([sum(f) for f in book["ready"]]) > 0),
        "direction",
    )


def test_heldout_replay():
    r = run_node("scripts/bank.cjs", "--check")
    require(
        r["counts"] == dict(win=165, loss=93, tie=222) and r["branches"] == 1440,
        "replay drift",
    )
    require(min(r["edges"]) > 0, "empty maps")


@pytest.mark.parametrize("n", [24, 36])
def test_williams(n):
    groups = defaultdict(Counter)
    positions = defaultdict(Counter)
    transitions = Counter()
    for seq in plans()["1"][:n]:
        conditions = []
        for i, opts in enumerate(seq):
            r = opts[0]
            key = (r["arm"], r["screen"], r["view"])
            groups[key, r["truth"]][i % 4] += 1
            if i % 4 == 0:
                conditions.append(key)
                positions[key][i // 4] += 1
            require(key == conditions[-1], "mixed condition block")
        require(len(set(conditions)) == 12, "condition balance")
        transitions.update(zip(conditions, conditions[1:]))
    require(
        len(groups) == 48
        and all(list(sorted(c.values())) == [n // 4] * 4 for c in groups.values()),
        "state position",
    )
    require(
        all(len(c) == 12 and set(c.values()) == {n // 12} for c in positions.values()),
        "block positions",
    )
    require(
        len(transitions) == 132 and set(transitions.values()) == {n // 12}, "carryover"
    )


@pytest.mark.parametrize("n", [24, 36])
def test_fleet_allocation(n):
    exposure = Counter()
    first = Counter()
    pos = defaultdict(Counter)
    for seq in plans()["2"][:n]:
        rows = [opts[0] for opts in seq]
        first[rows[0]["arm"]] += 1
        require(
            len({r["event"].rsplit("_", 1)[0] for r in rows}) == 24, "repeated route"
        )
        require(
            len({(r["arm"], r["map"], r["result"], r["difficulty"]) for r in rows})
            == 24,
            "strata",
        )
        for arm in "AB":
            require(
                sum(r["ai_wrong"] for r in rows if r["arm"] == arm) == 6,
                "wrong advice denominator",
            )
        for i, r in enumerate(rows):
            exposure[r["arm"], r["event"]] += 1
            pos[r["arm"], r["map"], r["difficulty"], r["result"]][i % 12] += 1
    require(
        set(first.values()) == {n // 2}
        and len(exposure) == 48
        and set(exposure.values()) == {n // 2},
        "arm crossover",
    )
    require(
        all(len(v) == 12 and set(v.values()) == {n // 12} for v in pos.values()),
        "stratum order",
    )


def test_signed_and_binary():
    d = [1, -2, 4, 3, 5, -6, 8, 9]
    require(
        abs(reference(d, method="exact").pvalue - wilcoxon(d)["p"]) < 1e-10,
        "exact signed ranks",
    )
    require(
        wilcoxon([0, 1, 1, 1, -1])["p"] == 0.625 and wilcoxon([0, 0])["p"] == 1,
        "tied ranks",
    )
    require(mcnemar(np.ones(6), np.zeros(6))["p"] == 0.03125, "exact discordance")
    require(mcnemar(np.ones(6), np.ones(6))["p"] == 1, "no discordance")


def test_power():
    require(
        binary_power(6, 1, 0, 0.05) == 1 and binary_power(5, 1, 0, 0.05) == 0,
        "discrete cutoff",
    )
    require(
        binary_power(24, 0.15, 0.15, 0.05) <= 0.05
        and binary_power(36, 0, 0, 0.05) == 0,
        "type I",
    )
    require(
        signed_power(24, 0, 0.05, 5000, np.random.default_rng(1)) < 0.07,
        "null simulation",
    )


def test_csv_validation(tmp_path):
    generate(tmp_path, 2)
    require(len(read(tmp_path, "synthetic")) == 144, "rows")
    with pytest.raises(ValueError):
        read(tmp_path, "session")
    p = next(tmp_path.glob("SYNTHETIC_2*.csv"))
    before = p.read_text()
    (tmp_path / "duplicate.csv").write_text(before)
    with pytest.raises(ValueError):
        read(tmp_path, "synthetic")
    (tmp_path / "duplicate.csv").unlink()
    p.write_text(before.replace("synthetic", "synthetic,secret"))
    with pytest.raises(ValueError):
        read(tmp_path, "synthetic")


def test_synthetic_pipeline(tmp_path):
    generate(tmp_path, 6)
    out = tmp_path / "fig"
    r = analyze(tmp_path, out)
    require(
        r["real_participants"] == 0
        and r["experiments"]["1"]["all"]["Blocked as ready"]["n"] == 6,
        "primary pairs",
    )
    require(r["experiments"]["1"]["retained"] < 288, "exclusions")
    for i in (1, 2):
        require(
            "SYNTHETIC ONLY" in (out / f"exp{i}.svg").read_text(encoding="utf8"),
            "figure label",
        )
        require((out / f"exp{i}.pdf").read_bytes().startswith(b"%PDF"), "PDF")
        require("bottomrule" in (out / f"exp{i}-clean.tex").read_text(), "LaTeX")


def test_assets_and_source():
    for p, v in json.loads((ROOT / "assets/index.json").read_text()).items():
        if p != "scope":
            require(
                hashlib.sha256((ROOT / p).read_bytes()).hexdigest() == v["sha256"], p
            )
    for folder in ("scripts", "tests"):
        for p in (ROOT / folder).glob("*.py"):
            require(
                not any(
                    isinstance(n, ast.Assert)
                    for n in ast.walk(ast.parse(p.read_text(encoding="utf8")))
                ),
                str(p),
            )
    for path in (
        "private.csv",
        "data/person.csv",
        "output/report.json",
        "web/sessions.csv",
        ".env",
        "notes.md",
    ):
        require(
            subprocess.run(["git", "check-ignore", "-q", path], cwd=ROOT).returncode
            == 0,
            "ignore " + path,
        )


def test_offline_scoring_key():
    require(
        run_node("scripts/plan.cjs")
        == json.loads((ROOT / "data/scoring.json").read_text()),
        "scoring key drift",
    )
