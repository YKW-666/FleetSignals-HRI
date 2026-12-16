"""Analyze complete browser exports. Report both all-trial and unflagged paired contrasts."""

import argparse, json
from collections import defaultdict, Counter
from pathlib import Path
import numpy as np
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.stats import binomtest, rankdata
from records import FLAGS, ROOT, read, require
from power import subset_counts


def wilcoxon(d):
    d = np.round(np.asarray(d, dtype=float), 10)
    d = d[d != 0]
    ranks = np.rint(rankdata(abs(d)) * 2).astype(int)
    w = min(int(ranks[d > 0].sum()), int(ranks[d < 0].sum()))
    counts = subset_counts(tuple(sorted(map(int, ranks))))
    return dict(
        test="Wilcoxon",
        stat=w / 2,
        nonzero=len(d),
        p=min(1.0, 2 * sum(counts[: w + 1]) / 2 ** len(d)),
    )


def mcnemar(a, b):
    x = int(((a == 1) & (b == 0)).sum())
    y = int(((a == 0) & (b == 1)).sum())
    return dict(
        test="McNemar", n10=x, n01=y, p=binomtest(x, x + y).pvalue if x + y else 1.0
    )


def contrast(pairs, binary, rng):
    if not pairs:
        return dict(n=0, status="no complete pairs")
    a, b = np.array(pairs, float).T
    d = b - a
    test = mcnemar(a, b) if binary else wilcoxon(d)
    ci = (
        np.quantile(rng.choice(d, (5000, len(d))).mean(1), [0.025, 0.975]).tolist()
        if len(d) > 1
        else None
    )
    return dict(
        n=len(d),
        a=float(a.mean()),
        b=float(b.mean()),
        delta=float(d.mean()),
        ci=ci,
        **test,
    )


def metrics(rows, exp, rng):
    groups = defaultdict(lambda: {"A": [], "B": []})
    for r in rows:
        groups[r["participant"]][r["arm"]].append(r)
    out = {}

    def add(name, fn, binary=False):
        pairs = [
            (fn(arms["A"]), fn(arms["B"]))
            for arms in groups.values()
            if arms["A"] and arms["B"]
        ]
        out[name] = contrast([p for p in pairs if None not in p], binary, rng)

    def avg(rs, col):
        values = [float(r[col]) for r in rs if r[col] != ""]
        return float(np.mean(values)) if values else None

    if exp == "1":

        def critical(rs):
            return next(
                (
                    int(r["answer"] == "ready")
                    for r in rs
                    if r["screen"] == "off"
                    and r["view"] == "middle_eight"
                    and r["truth"] == "blocked"
                ),
                None,
            )

        add("Blocked as ready", critical, True)
        for screen in ("off", "on"):
            for view in ("whole", "middle_eight", "middle_hidden"):
                add(
                    screen + " " + view,
                    lambda rs: avg(
                        [r for r in rs if r["view"] == view and r["screen"] == screen],
                        "correct",
                    ),
                )
        for state in ("request", "yield", "blocked", "ready"):
            add(
                state + " accuracy",
                lambda rs: avg([r for r in rs if r["truth"] == state], "correct"),
            )
        add("Unsure", lambda rs: sum(r["answer"] == "unsure" for r in rs) / len(rs))
    else:
        add("Wrong advice uptake", lambda rs: avg(rs, "adopted_wrong"))

        def any_uptake(rs):
            eligible = [r["adopted_wrong"] for r in rs if r["ai_wrong"] == "1"]
            return int("1" in eligible) if len(eligible) == 6 else None

        add("Any wrong uptake", any_uptake, True)
        for col in ("extra", "regret", "max_wait"):
            add(col, lambda rs: avg(rs, col))
    add("Accuracy", lambda rs: avg(rs, "correct"))
    add("Decision ms", lambda rs: float(np.median([r["rt_ms"] for r in rs])))
    return out


def figures(report, out):
    plt.rcParams.update(
        {
            "font.size": 9,
            "svg.fonttype": "none",
            "svg.hashsalt": "fs1",
            "pdf.fonttype": 42,
            "font.family": "DejaVu Sans",
            "axes.spines.top": False,
            "axes.spines.right": False,
        }
    )
    tag = report["label"]
    for exp, results in report["experiments"].items():
        keys = (
            ["Accuracy", "Blocked as ready", "Unsure"]
            if exp == "1"
            else ["Accuracy", "Wrong advice uptake", "Any wrong uptake"]
        )
        fig, ax = plt.subplots(figsize=(7.1, 3.4))
        ax.axvline(0, color="#859495", lw=1, ls="--")
        for mode, dy, color, marker in [
            ("all", 0.11, "#075956", "o"),
            ("clean", -0.11, "#ac441e", "s"),
        ]:
            for i, key in enumerate(keys):
                r = results[mode][key]
                y = 2 - i + dy
                ax.plot(
                    [],
                    [],
                    marker,
                    color=color,
                    label=("All trials" if mode == "all" else "Unflagged")
                    if i == 0
                    else None,
                )
                if not r["n"]:
                    continue
                if r["ci"]:
                    ax.hlines(y, *[100 * v for v in r["ci"]], color=color, lw=1.7)
                ax.plot(100 * r["delta"], y, marker, color=color, ms=5)
        ax.set_yticks([2, 1, 0], keys)
        ax.set_ylim(-0.55, 2.55)
        ax.set_xlabel(
            "Mean paired difference B − A (percentage points) · 95% bootstrap CI"
        )
        ax.legend(loc="upper center", bbox_to_anchor=(0.5, 1.21), ncol=2, frameon=False)
        fig.suptitle(f"Experiment {exp}   /   {tag}", fontsize=11, fontweight="bold")
        fig.subplots_adjust(left=0.24, right=0.97, bottom=0.18, top=0.73)
        fig.savefig(out / f"exp{exp}.svg", metadata={"Date": None})
        fig.savefig(out / f"exp{exp}.pdf", metadata={"CreationDate": None})
        plt.close(fig)
        for mode in ("all", "clean"):
            tex = [
                r"% \usepackage{booktabs}",
                r"\begin{table*}",
                r"\centering\small",
                r"\caption{Experiment "
                + exp
                + " / "
                + tag
                + " / "
                + mode
                + r". Paired means and 95\% bootstrap intervals.}",
                r"\begin{tabular}{lrrrrllr}",
                r"\toprule",
                r"Outcome & $n$ & A & B & $B-A$ & CI & Test & $p$ \\",
                r"\midrule",
            ]
            for key, r in results[mode].items():
                name = key.replace("_", " ")
                if r["n"] == 0:
                    tex.append(
                        name + r" & 0 & \multicolumn{6}{c}{No complete pairs} \\"
                    )
                    continue
                ci = "[%.3f, %.3f]" % tuple(r["ci"]) if r["ci"] else "--"
                tex.append(
                    f"{name} & {r['n']} & {r['a']:.3f} & {r['b']:.3f} & {r['delta']:.3f} & {ci} & {r['test']} & {r['p']:.3g} "
                    + r"\\"
                )
            tex.extend([r"\bottomrule", r"\end{tabular}", r"\end{table*}"])
            (out / f"exp{exp}-{mode}.tex").write_text(
                "\n".join(tex) + "\n", encoding="utf8"
            )


def analyze(folder, out, source="synthetic", seed=1812):
    rows = read(folder, source)
    out.mkdir(parents=True, exist_ok=True)
    n = len({r["participant"] for r in rows})
    label = {
        "synthetic": "SYNTHETIC ONLY (0 real participants)",
        "automation": "BROWSER TEST (0 real participants)",
        "session": "Participant sessions",
    }[source]
    result = dict(
        label=label,
        real_participants=n if source == "session" else 0,
        slots=n,
        bootstrap=5000,
        seed=seed,
        experiments={},
    )
    for exp in ("1", "2"):
        rs = [r for r in rows if r["exp"] == exp]
        if not rs:
            continue
        clean = [r for r in rs if not any(r[k] for k in FLAGS)]
        result["experiments"][exp] = dict(
            rows=len(rs),
            retained=len(clean),
            flags={f: sum(r[f] for r in rs) for f in FLAGS},
            arms=dict(Counter(r["arm"] for r in clean)),
            all=metrics(rs, exp, np.random.default_rng(seed)),
            clean=metrics(clean, exp, np.random.default_rng(seed)),
        )
    figures(result, out)
    (out / "summary.json").write_text(
        json.dumps(result, indent=2, allow_nan=False), encoding="utf8"
    )
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument(
        "--source", choices=["synthetic", "automation", "session"], default="synthetic"
    )
    args = parser.parse_args()
    require(
        args.source != "session"
        or not args.folder.resolve().is_relative_to(
            (ROOT / "output/playwright").resolve()
        ),
        "automation files",
    )
    report = analyze(
        args.folder, ROOT / "output" / ("analysis-" + args.source), args.source
    )
    print(
        report["label"],
        {k: (v["rows"], v["retained"]) for k, v in report["experiments"].items()},
    )
