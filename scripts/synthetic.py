"""Fictitious records only. Effects are arbitrary plumbing inputs."""

import random, csv, argparse
from records import plans, require, ROOT


def generate(folder, n=36, seed=1812):
    rng = random.Random(seed)
    require(1 <= n <= 36, "1–36 slots")
    folder.mkdir(exist_ok=True, parents=True)
    for slot in range(1, n + 1):
        pid = f"P{slot:02}"
        ability = rng.uniform(-0.15, 0.15)
        for exp in ("1", "2"):
            rows = []
            for i, choices in enumerate(plans()[exp][slot - 1], 1):
                b = choices[0]["arm"] == "B"
                good = rng.random() < 0.58 + 0.09 * b + ability
                pool = [o for o in choices if bool(o["correct"]) == good]
                score = rng.choice(pool or choices)
                rt = int(rng.lognormvariate(7 if exp == "1" else 8.8, 0.45))
                exposure = frames = gap = 0
                if exp == "1":
                    exposure = rng.choice([1016] * 29 + [1180])
                    frames = rng.randint(35, 61)
                    gap = rng.randint(17, 43)
                rows.append(
                    dict(
                        schema="fs1",
                        consent=0,
                        source="synthetic",
                        participant=pid,
                        exp=exp,
                        trial=i,
                        **score,
                        rt_ms=rt,
                        exposure_ms=exposure,
                        frames=frames,
                        max_gap_ms=gap,
                        blur=int(rng.random() < 0.02),
                        overrun=int(exposure > 1100),
                        low_fps=0,
                        timeout=int(rt > (15000 if exp == "1" else 60000)),
                    )
                )
            with (folder / f"SYNTHETIC_{exp}_{pid}.csv").open(
                "w", encoding="utf8", newline=""
            ) as f:
                writer = csv.DictWriter(f, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--n", type=int, default=36)
    args = parser.parse_args()
    generate(ROOT / "output" / f"synthetic-{args.n}", args.n)
    print("synthetic only, real_participants = 0")
