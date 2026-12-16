"""End-to-end offline release rehearsal. No source folders or real records are read."""

import os, sys, subprocess, json, hashlib, re, ast
from records import ROOT, require

OUT = ROOT / "output"
os.environ.update(
    PYTHONDONTWRITEBYTECODE="1", MPLCONFIGDIR=str(OUT / "mpl"), PYTHONUTF8="1"
)
OUT.mkdir(exist_ok=True)


def run(*cmd):
    result = subprocess.run(
        cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf8"
    )
    if result.returncode:
        raise RuntimeError(result.stdout)
    return result.stdout


def py(*args):
    return run(sys.executable, "-B", *args)


def load(p):
    return json.loads((ROOT / p).read_text(encoding="utf8"))


def main():
    lamp = json.loads(run("node", "scripts/verify.cjs"))
    bank = json.loads(run("node", "scripts/bank.cjs", "--check"))
    tests = {}
    for name, options in [("normal", []), ("optimized", ["-O"])]:
        log = py(*options, "-m", "pytest", "tests", "-q")
        print(name, log.strip(), flush=True)
        (OUT / (name + ".log")).write_text(log, encoding="utf8")
        tests[name] = int(re.search(r"(\d+) passed", log)[1])
    print(run("node", "scripts/browser.cjs"), flush=True)
    py("scripts/analyze.py", "output/playwright", "--source", "automation")
    py("scripts/synthetic.py")
    py("scripts/analyze.py", "output/synthetic-36")
    py("scripts/power.py")
    sim = load("output/analysis-synthetic/summary.json")
    auto = load("output/analysis-automation/summary.json")
    require(sim["real_participants"] == auto["real_participants"] == 0, "provenance")
    power = load("output/power.json")
    power["grid"] = [v for v in power["grid"] if 24 <= v["n"] <= 36]
    views = {
        k: dict(
            old_pairs=len(lamp["legacy"][k]["pairs"]),
            new_pairs=len(v["pairs"]),
            min_hamming=v["min"],
        )
        for k, v in lamp["current"].items()
        if not k.startswith("window")
    }
    files = sorted(
        [
            *ROOT.glob("scripts/*.*"),
            *ROOT.glob("web/*.*"),
            *ROOT.glob("tests/test_*.py"),
            *ROOT.glob("data/*.*"),
            ROOT / "index.html",
            ROOT / "assets/index.json",
        ]
    )
    digest = hashlib.sha256()
    for p in files:
        payload = p.read_bytes().replace(b"\r\n", b"\n")
        digest.update(
            p.relative_to(ROOT).as_posix().encode()
            + b"\0"
            + hashlib.sha256(payload).digest()
        )
        if p.suffix == ".py":
            require(
                not any(
                    isinstance(n, ast.Assert) for n in ast.walk(ast.parse(payload))
                ),
                p,
            )
    code = json.loads((ROOT / "web/code.js").read_text().split("=", 1)[1].strip()[:-1])
    code["patterns"] = code.pop("frames")
    lamp["timeline_frames"] = lamp.pop("frames")
    require(
        [r["rows"] for r in sim["experiments"].values()] == [1728, 864],
        "synthetic coverage",
    )
    require(
        [r["rows"] for r in auto["experiments"].values()] == [96, 48],
        "browser coverage",
    )
    report = dict(
        real_participants=0,
        release="local_review_only",
        python_bare_asserts=0,
        source_digest=digest.hexdigest(),
        pytest=tests,
        offline_playwright=load("output/playwright/report.json"),
        lighting={
            **{k: v for k, v in lamp.items() if k not in ("current", "legacy")},
            "views": views,
            "cross_time": True,
            "lit_per_frame": 6,
            **code,
        },
        fleet={
            **bank,
            "strata": 12,
            "practice": 2,
            "wrong_advice_per_arm": 6,
            "gap_threshold": 40,
        },
        assets=load("assets/index.json"),
        allocation={
            "slots": 36,
            "full_balance_n": [24, 36],
            "formal_per_person": [48, 24],
            "practice_per_person": [4, 2],
        },
        synthetic_slots=sim["slots"],
        synthetic={
            k: dict(
                rows=r["rows"],
                unflagged=r["retained"],
                flags=r["flags"],
                paired_n={
                    mode: {
                        metric: v["n"]
                        for metric, v in r[mode].items()
                        if metric
                        in (
                            "Blocked as ready",
                            "Wrong advice uptake",
                            "Decision ms",
                            "Any wrong uptake",
                        )
                    }
                    for mode in ("all", "clean")
                },
            )
            for k, r in sim["experiments"].items()
        },
        power_assumptions=power,
        review=[
            "verification.json",
            "scripts/optimize.py",
            "web/design.js",
            "scripts/analyze.py",
        ],
    )
    (OUT / "verification.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n",
        encoding="utf8",
        newline="\n",
    )
    print("Verified. Compare output/verification.json with the sealed snapshot.")


if __name__ == "__main__":
    main()
