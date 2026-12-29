"""Recompute the benchmark aggregates. Requires Python 3.10+ and NumPy."""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean, median

import numpy as np


def read(folder, name):
    with (folder / (name + ".csv")).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def check(actual, expected, where):
    require(math.isclose(float(actual), float(expected), rel_tol=1e-8, abs_tol=1e-9),
            f"{where}: recomputed {actual}, expected {expected}")


def key(row):
    return row["setting"], row["method"], row["sample"]


def index(rows):
    groups = defaultdict(list)
    for row in rows:
        groups[key(row)].append(row)
    return groups


def paired_comparisons(samples):
    settings = [
        ("G", "casdiffmvs", "G", "casmvsnet", "overall_mm"),
        ("N2", "resplat", "N2", "mvsplat", "psnr_db"),
        ("A2-10", "freesplat", "A2-3", "freesplat", "psnr_db"),
        ("P-NVS", "pansplat", "P-NVS", "cylindersplat", "ws_psnr_db"),
    ]
    comparisons = []
    for left, method_a, right, method_b, field in settings:
        def scores(group, method):
            return {x["sample"]: float(x[field]) for x in samples
                    if x["setting"] == group and x["method"] == method}
        a, b = scores(left, method_a), scores(right, method_b)
        require(a.keys() == b.keys() and a, (left, right, field))
        differences = np.array([a[s] - b[s] for s in sorted(a)])
        rng = np.random.default_rng(2026)
        means = rng.choice(differences, size=(100000, len(a)), replace=True).mean(axis=1)
        lo, hi = np.quantile(means, [0.025, 0.975])
        wins = (differences < 0) if field == "overall_mm" else (differences > 0)
        comparisons.append(dict(setting_a=left, method_a=method_a, setting_b=right,
                                method_b=method_b, metric=field, n=len(a), wins_a=int(wins.sum()),
                                mean_a_minus_b=float(differences.mean()), median_a_minus_b=float(np.median(differences)),
                                ci95_low=float(lo), ci95_high=float(hi)))
    return comparisons


def proximity_summary(rows):
    groups = []
    for setting in ("A2-3", "A2-10"):
        group = [r for r in rows if r["setting"] == setting]
        require(len(group) == 32, setting)
        groups.append({(r["sample"], r["target"]) for r in group})
        print(setting, "FreeSplat means (frame gap, metres, degrees):",
              *(round(mean(float(x[k]) for x in group), 6)
                for k in ("frame_gap", "center_distance_m", "optical_axis_angle_deg")))
    require(groups[0] == groups[1] and len(groups[0]) == 32, "FreeSplat target mismatch")


def verify(folder):
    data = folder / "records" if (folder / "records").is_dir() else folder
    samples = read(data, "samples")
    inputs = read(folder, "inputs")
    configs = read(data, "configurations")
    results = read(folder, "results")
    frame = index(read(data, "frames"))
    poses = index(read(data, "poses"))
    extras = index(read(data, "separate"))
    trials_all = read(data, "runs")
    runs = index([x for x in trials_all if x["run"] == "reported"])
    trial_by_id = {(key(x), x["run"], x["repeat"]): x for x in trials_all}
    require(len(trial_by_id) == len(trials_all) == 3099, "Missing or duplicate trial")
    samples_by_key = {key(x): x for x in samples}
    require(len(samples) == len(samples_by_key) == len(inputs) == 1025, "Unexpected sample count")
    require(samples_by_key.keys() == runs.keys() == {key(x) for x in inputs}, "Mismatched sample IDs")
    require(len(configs) == len(results) == 77, "Expected 77 configurations")
    require(len({c["method"] for c in configs}) == 63, "Expected 63 methods")
    require(sum(len(x) for x in frame.values()) == 3752, "Frame count")
    require(sum(len(x) for x in poses.values()) == 452, "Pose-pair count")
    conditions = {(c["setting"], c["method"]): c for c in configs}
    require(len(conditions) == len(configs), "Duplicate configuration")
    options = json.loads((data / "settings.json").read_text(encoding="utf-8"))
    require(len(options) == len(configs), "Missing settings")
    for o in options:
        c = conditions[o["setting"], o["method"]]
        require(c["weight_sha256"].split(" | ") == [item["sha256"] for item in o["checkpoint_files"]],
                "Checkpoint manifest mismatch")
    frames_by_sample = {}
    for x in inputs:
        group = (x["setting"], x["sample"])
        pair = x["source_frames"], x["target_frames"]
        require(frames_by_sample.setdefault(group, pair) == pair, group)
        require(not set(pair[0].split()).intersection(pair[1].split()), group)
    for (setting, sample), (sources, targets) in frames_by_sample.items():
        if setting == "A2-3":
            more, other_targets = frames_by_sample["A2-10", sample]
            require(set(sources.split()) < set(more.split()) and targets == other_targets, sample)
    protocol = json.loads((data / "protocol.json").read_text(encoding="utf-8"))
    threshold = protocol["pose_auc_deg"]
    by_method = defaultdict(list)
    for k, sample in samples_by_key.items():
        s, m, _ = k
        trials = runs[k]
        require(sorted(x["repeat"] for x in trials) == ["1", "2", "3"], k)
        check(median(float(x["total"]) for x in trials), sample["median_total"], k)
        check(max(float(x["peak_allocated_gib"]) for x in trials), sample["max_peak_allocated_gib"], k)
        if k in extras:
            stage = "median_fusion_evaluator_s" if s == "G" else "median_depth_prior_generation_s"
            check(median(float(x["seconds"]) for x in extras[k]), sample[stage], k)
        if s == "G":
            check((float(sample["accuracy_mm"]) + float(sample["completeness_mm"])) / 2, sample["overall_mm"], k)
        else:
            expected = 2 if s in {"P-G", "A3"} else int(conditions[s, m]["target_views"])
            require(len(frame[k]) == expected, (k, "frame count"))
            for field in ("psnr_db", "ws_psnr_db", "ssim", "lpips", "accuracy_m", "completeness_m",
                          "fscore_05m", "depth_baseline_absrel", "depth_baseline_mae_m"):
                if sample[field]:
                    check(mean(float(row[field]) for row in frame[k]), sample[field], (k, field))
        if s in {"A3", "P-G"}:
            require(len(poses[k]) == (3 if s == "A3" else 1), k)
            scores = []
            for row in poses[k]:
                err = max(float(row["rotation_deg"]), float(row["translation_deg"]))
                scores.append(100 * max(0, 1 - err / threshold))
                check(scores[-1], row["auc_contribution_pct"], k)
            check(mean(scores), sample["auc_at_30_pct"], k)
            for field in ("rotation_deg", "translation_deg"):
                check(mean(float(row[field]) for row in poses[k]), sample[field], (k, field))
        by_method[s, m].append(sample)

    stages = read(data, "stages")
    require(len(stages) == 798 and len({key(x)[:2] for x in stages}) == 21, "Stage count")
    for stage in stages:
        require(key(stage) in samples_by_key, key(stage))
        run = "reported" if stage["measurement"] == "formal_record" else "stage_rerun"
        keys = stage["raw_keys"].split()
        for i in (1, 2, 3):
            trial = trial_by_id[key(stage), run, str(i)]
            seconds = float(trial[keys[0]])
            for sign, name in zip(keys[1::2], keys[2::2]):
                require(sign in {"+", "-"}, keys)
                seconds += (1 if sign == "+" else -1) * float(trial[name])
            check(seconds / int(stage["divisor"]), stage[f"repeat_{i}_s"], (key(stage), stage["metric"]))
        check(median(float(stage[f"repeat_{i}_s"]) for i in (1, 2, 3)), stage["median_s"], key(stage))

    count = 0
    seen = set()
    for row in results:
        cid = row["group"].split(":")[0], row["id"]
        require(cid not in seen, cid)
        seen.add(cid)
        sample_rows = by_method[cid]
        c = conditions[cid]
        require(len(sample_rows) == int(row["samples"]) == int(c["valid_samples"]), cid)
        for field, expected in row.items():
            if not expected or field in {"id","name","mechanism","dataset","group","setup","views","targets","samples"}:
                continue
            if field in {"system_params", "offline_prior_params"}:
                value = int(c[field])
            elif field in {"fscore_train_05m","fscore_val_05m"}:
                split = field.split("_")[1]
                part = [float(x["fscore_05m"]) for x in sample_rows if x["scannet_split"] == split]
                require(len(part) == 4, (cid, split))
                value = mean(part)
            elif field == "estimated_with_prior_s":
                value = mean(float(x["median_total"]) + float(x["median_depth_prior_generation_s"]) for x in sample_rows)
            else:
                value = mean(float(x[field]) for x in sample_rows)
            check(value, expected, (cid, field))
            count += 1
    require(seen == set(by_method) == set(conditions), "Configuration mismatch")
    published = read(data, "comparisons")
    require(len(published) == 4, "Comparison count")
    for actual, expected in zip(paired_comparisons(samples), published):
        for field, number in actual.items():
            if isinstance(number, str):
                require(number == expected[field], field)
            else:
                check(number, expected[field], field)
        print(actual["method_a"], "minus", actual["method_b"], actual["metric"],
              "mean and CI:", *(round(actual[k], 6) for k in ("mean_a_minus_b", "ci95_low", "ci95_high")))
    proximity_summary(read(data, "proximity"))
    print(f"Verified {len(results)} configurations, {len(samples)} samples and {count} aggregate values.")


if __name__ == "__main__":
    verify(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent)
