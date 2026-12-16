"""Enumerate address permutations and staggered wavefronts, without training data."""

from itertools import permutations, combinations, product
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
NAMES = ("request", "yield", "blocked", "ready")


def frames(state, outer, inner, delay, right):
    # One protected address and one traveller per eight pixels.
    result = []
    for step in range(4 + 2 * delay):
        x, y, z = (min(3, max(0, step - j * delay)) for j in range(3))
        motion = {
            "request": (1 + 2 * x, 15 - 2 * y, 22 - 2 * x),
            "yield": (7 - 2 * x, 9 + 2 * y, 16 + 2 * x),
            "blocked": (5, 23 - inner, 18),
            "ready": (1 + 2 * x, 9 + 2 * y, 16 + 2 * z),
        }[state]
        row = sorted((outer, inner, 23 - right, *motion))
        if not result or result[-1] != row:
            result.append(row)
    return result


def optimize():
    # Require the outer address for yield at the ends and request in the inner pair.
    best = None
    count = 0
    windows = [255 << i for i in range(17)] + [63, 63 << 18, 0xF0000F]
    sides = ((4, 0, 2, 6), (6, 0, 2, 4), (6, 0, 4, 2), (4, 0, 6, 2))
    for left, right, mid, delay in product(
        sides, sides, permutations(range(8, 16, 2)), product(range(3), repeat=3)
    ):
        code = {
            s: frames(s, left[i], mid[i], d, right[i])
            for i, (s, d) in enumerate(zip(NAMES, (delay[0], delay[1], 0, delay[2])))
        }
        masks = [[sum(1 << p for p in a) for a in seq] for seq in code.values()]
        diff = {a ^ b for u, v in combinations(masks, 2) for a, b in product(u, v)}
        distances = [min((mask & w).bit_count() for mask in diff) for w in windows]
        # Maximin first. Prefer a forward cascade, symmetric stops and larger margins.
        score = (
            min(distances),
            int(delay[2] > 0),
            int(left[2] == right[2]),
            sum(distances),
            mid[0] - mid[1],
            delay[2],
            -sum(delay[:2]),
        )
        count += 1
        if best is None or score > best[0]:
            best = (score, code, delay, distances)
    score, code, delay, distances = best
    return dict(
        candidates=count,
        phase_lags=delay,
        sliding8_min_distance=distances[:17],
        frames=code,
    )


def emit():
    return "globalThis.CODE=" + json.dumps(optimize(), separators=(",", ":")) + ";\n"


if __name__ == "__main__":
    (ROOT / "web/code.js").write_text(emit(), encoding="utf8", newline="\n")
