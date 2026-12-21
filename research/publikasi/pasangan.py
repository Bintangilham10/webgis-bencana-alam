"""Exploratory agreement of two rules on the matched episode set (not human labels)."""
from pathlib import Path
import csv
import math
from collections import Counter
from datetime import date

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "results"


def rows(filename):
    with (DATA / filename).open(newline="", encoding="utf-8-sig") as stream:
        return list(csv.DictReader(stream))


def by_id(items):
    result = {row["id"]: row for row in items}
    if len(result) != len(items) or "" in result:
        raise ValueError("Duplicate or missing episode ID")
    return result


def paired(base, extra, threshold):
    left, right = by_id(base), by_id(extra)
    if left.keys() != right.keys():
        raise ValueError("The two analyses use different episode lists")
    counts = {(i, j): 0 for i in (0, 1) for j in (0, 1)}
    for key, case in left.items():
        alt = right[key]
        if any(alt[k] != case[k] for k in ("nama", "awal", "level_v1", "skor_pemicu")):
            raise ValueError(f"Case information differs for {key}")
        if not case["konkordansi"]:
            if case["n_kontrol"] and float(case["n_kontrol"]) != 0:
                raise ValueError(f"Unexplained missing concordance for {key}")
            continue
        level, rain = float(case["level_v1"]), float(alt["hujan_3hari"])
        if (not math.isfinite(rain) or rain < 0 or level not in (0, 1, 2, 3)
                or not 0 <= float(case["konkordansi"]) <= 1 or not float(case["n_kontrol"]) > 0):
            raise ValueError(f"Invalid level, rain or reference set for {key}")
        counts[int(level >= 1), int(rain >= threshold)] += 1
    return counts


def main():
    policy = {r["skor"]: r for r in rows("rq_l4_pembanding.csv")
              if r["bagian"] == "pembanding_laju" and r["analisis"] == "waspada | ambang beku"}
    threshold = float(policy["hujan_3hari"]["ambang"])
    base = rows("rq_l4_kasus.csv")
    counts = paired(base, rows("rq_l4_pembanding_kasus.csv"), threshold)
    # The 00Z+1 forecast for a two-day window ending on D must exist at D−2.
    # The first archived cycle was 1 October. Check lost pairs case by case.
    eligible = by_id(base)
    seen = Counter()
    proposed = 0
    for episode in rows("rq_l4_kejadian.csv"):
        dates = [date.fromisoformat(d) for d in episode["rujukan"].split(";") if d]
        proposed += len(dates)
        available = [d for d in dates if d >= date(2026, 10, 3)]
        if len(available) != float(eligible.pop(episode["id"])["n_kontrol"] or 0):
            raise ValueError("Check the reason for missing reference windows")
        seen.update((episode["satuan"], d) for d in available)
    if eligible:
        raise ValueError("Unmatched case identifiers")
    print("Proposed, usable, unique, multiplicities:", proposed, sum(seen.values()),
          len(seen), dict(Counter(seen.values())))
    for axis, rule in enumerate(("level_v1", "hujan_3hari")):
        n = sum(counts.values())
        flagged = sum(v for key, v in counts.items() if key[axis])
        if n != float(policy[rule]["n_kasus"]) or not math.isclose(flagged / n, float(policy[rule]["a"])):
            raise ValueError(f"Frequency differs from the frozen table for {rule}")
    with (HERE / "paired-windows.csv").open("w", newline="", encoding="utf-8") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow(["level_v1_at_least_1", f"three_day_rain_at_least_{threshold:g}_mm", "matched_episodes"])
        out.writerows((i, j, v) for (i, j), v in counts.items())
    print(counts)


if __name__ == "__main__":
    main()
