"""Shared validation for the browser and the synthetic fixture generator."""

from pathlib import Path
from functools import lru_cache
import csv, json, re

ROOT = Path(__file__).resolve().parents[1]
FLAGS = ("blur", "overrun", "low_fps", "timeout")
TIMES = ("rt_ms", "exposure_ms", "frames", "max_gap_ms")


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


@lru_cache
def plans():
    book = json.loads((ROOT / "data/scoring.json").read_text(encoding="utf8"))
    return {
        k: [[book["rows"][i] for i in seq] for seq in v]
        for k, v in book["plans"].items()
    }


def read(folder, source):
    rows = []
    seen = set()
    for path in sorted(Path(folder).glob("*.csv")):
        with path.open(encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            block = list(reader)
        require(
            block and len(reader.fieldnames) == len(set(reader.fieldnames)),
            f"{path.name}: invalid CSV",
        )
        pid, exp = block[0]["participant"], block[0]["exp"]
        require(
            exp in ("1", "2") and re.fullmatch(r"P(0[1-9]|[12][0-9]|3[0-6])", pid),
            "invalid slot",
        )
        expected = plans()[exp][int(pid[1:]) - 1]
        require(
            len(block) == len(expected) and (exp, pid) not in seen,
            "incomplete or duplicate session",
        )
        seen.add((exp, pid))
        for i, (r, options) in enumerate(zip(block, expected), 1):
            meta = dict(
                schema="fs1",
                consent="0" if source == "synthetic" else "1",
                participant=pid,
                source=source,
                exp=exp,
                trial=str(i),
            )
            require(
                all(r[k] == v for k, v in meta.items()),
                "source, order or session mismatch",
            )
            require(
                set(r) == set(meta) | set(options[0]) | set(TIMES) | set(FLAGS),
                "unexpected columns",
            )
            require(
                any(
                    all(str(v) == r[k] for k, v in choice.items()) for choice in options
                ),
                "score or condition mismatch",
            )
            for k in TIMES + FLAGS:
                r[k] = int(r[k])
                require(r[k] >= 0, "negative timing")
            require(all(r[k] in (0, 1) for k in FLAGS), "non-binary flag")
            require(
                (exp == "1" and r["exposure_ms"] >= 1000 and r["frames"] > 0)
                or (exp == "2" and all(r[k] == 0 for k in TIMES[1:])),
                "exposure fields",
            )
            require(
                r["overrun"] == int(r["exposure_ms"] > 1100)
                and r["low_fps"]
                == int(exp == "1" and (r["frames"] < 20 or r["max_gap_ms"] > 100))
                and r["timeout"] == int(r["rt_ms"] > (15000 if exp == "1" else 60000)),
                "timing flag mismatch",
            )
            rows.append(r)
    require(rows, "no exported CSV files")
    return rows
