"""Export the public numerical evidence for the measured comparison."""
import json
import re
from pathlib import Path
from statistics import mean
from zipfile import ZIP_DEFLATED, ZipFile

import yaml

from export_data import read_csv, export_csv, STUDY, SOURCE_LABELS

# Official ScanNet partitions for the eight supplied windows.
SPLITS = {
    "train": {"scene0000_01", "scene0079_00", "scene0158_00", "scene0521_00"},
    "val": {"scene0316_00", "scene0553_00", "scene0616_00", "scene0653_00"},
}
CAMERAS = {
    "源 RGB、DTU 标定": "Source RGB and DTU calibration",
    "仅源 RGB": "Source RGB only",
    "源 RGB、标定及目标相机，目标 RGB 留作评分": "Source RGB, calibration and target cameras. Target RGB held out",
    "两张源 ERP、已知球面成像模型": "Two source panoramas and spherical projection",
    "两张源 ERP、源及目标位姿、源 UniK3D 深度和置信度": "Two source panoramas, source and target poses, UniK3D depth and confidence",
}
KEYS = ["setting", "method", "sample"]
QUALITY = """accuracy_mm completeness_mm overall_mm accuracy_valid_fraction completeness_valid_fraction
points_after_sampling points_prediction_scored points_reference_scored accuracy_m completeness_m
precision_05m recall_05m fscore_05m coverage points_prediction points_reference psnr_db ws_psnr_db
ssim lpips depth_baseline_absrel depth_baseline_mae_m depth_baseline_rmse_m depth_baseline_delta_1
depth_baseline_coverage depth_baseline_scale_m_per_prediction_unit""".split()
SETTING_KEYS = """preset views input_hw input_px image_width camera_input camera_priors compression
token_ba alignment pair_graph revisits pose_recovery anchor temporal_inference mode camera
attention scale_frames memory_batches num_calibrated_views depth_sources depth_range depth_bounds
depth_bins reference_cameras query_frame samples_per_ray volume_resolution render_offset_mm
render_cameras source_mode source_set ray_batch confidence translations_in_model prediction_space
graph bbox scene_scale native_ray_bounds input_pose_scale target_alignment camera_scale source_encoder
near_far equi2equi pixel_cross_attention_ray_chunk deformable_attention_backend""".split()


def split_name(sample):
    scan = sample.rsplit("_", 1)[0]
    return next(part for part, scans in SPLITS.items() if scan in scans)


def select(mapping, fields):
    return {k: mapping[k] for k in fields if k in mapping}


def settings(env):
    config = env.get("configuration", {})
    if isinstance(config, str):
        config = {"hydra": config}
    output = select(config, SETTING_KEYS)
    if "depth_sources" in output:
        output["depth_sources"] = ["/".join(Path(p).parts[-2:]) for p in output["depth_sources"]]
    if "hydra" in config:
        preset = yaml.safe_load(config["hydra"])
        dataset = preset.get("dataset", {})
        encoder = preset.get("model", {}).get("encoder", {})
        output["dataset_preset"] = select(dataset, [
            "image_shape", "make_baseline_1", "baseline_epsilon", "background_color",
            "cameras_are_circular", "near", "far", "max_fov", "normalize_focal",
        ])
        output["encoder_preset"] = select(encoder, [
            "name", "num_depth_candidates", "num_surfaces", "gaussians_per_pixel",
            "gaussians_per_axis", "voxel_resolution", "grid_finest_voxel", "grid_num_levels",
            "num_scales", "shim_patch_size", "num_monocular_samples", "downscale_factor",
            "multiview_trans_attn_split", "num_transformer_layers", "num_views",
        ])
    if "mmengine" in config:
        scalars = re.findall(r"^(\w+) = ([-.\d]+)$", config["mmengine"], re.M)
        output["model_preset"] = {k: float(v) for k, v in scalars if k in {
            "near", "far", "gpv", "num_heads", "hybrid_attn_anchors", "hybrid_attn_points"}}
    return output


def run_manifest(root, rows):
    configs = []
    details = []
    for record in rows:
        folder = root / "详细运行记录/正式/runs" / record["setting"] / record["method"]
        env = json.loads((folder / "environment.json").read_text(encoding="utf-8"))
        files = env["checkpoint_files"]
        hashes = [w["sha256"] for w in files]
        if (env["commit"] != record["commit"] or hashes != record["weight_sha256"].split(" | ")
                or not re.fullmatch("[0-9a-f]{40}", env["commit"])
                or not all(re.fullmatch("[0-9a-f]{64}", h) for h in hashes)):
            raise ValueError(record["method"])
        adapter = env["adapter"]
        row = select(record, """setting method variant source_views target_views valid_samples
            source_rgb_hw evaluation_hw batch_size precision gpu torch tensorflow cuda
            system_params core_params extra_params offline_prior_params author_source commit""".split())
        row["evaluation_hw"] = row["evaluation_hw"].replace("DTU 点云", "DTU point cloud").replace(" 源参考", " source reference")
        row.update(dataset=SOURCE_LABELS[record["setting"]],
                   inputs=CAMERAS[record["camera_condition"]], python=env["python"].split()[0],
                   checkpoint_files=" | ".join(Path(w["path"]).name for w in files),
                   weight_sha256=" | ".join(hashes),
                   adapter=Path(adapter.get("file", adapter["name"])).name,
                   matmul_tf32=env.get("matmul_tf32", ""), cudnn_tf32=env.get("cudnn_tf32", ""))
        configs.append(row)
        details.append(dict(setting=row["setting"], method=row["method"],
                            adapter=row["adapter"], options=settings(env),
                            checkpoint_files=[dict(name=Path(w["path"]).name, bytes=w["bytes"],
                                                   sha256=w["sha256"]) for w in files]))
    return configs, details


def save_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def export_records(project, dist):
    root = project / STUDY
    data = dist / "data"
    dest = data / "records"
    dest.mkdir(exist_ok=True)
    samples = read_csv(root / "metrics_per_sample.csv")
    configs, details = run_manifest(root, read_csv(root / "主表_运行条件与指标.csv"))
    export_csv(dest / "configurations.csv", configs, list(configs[0]))
    save_json(dest / "settings.json", details)
    fusion = {(v["method"], v["sample"]): v for v in read_csv(root / "全景融合点云_逐序列.csv")}
    fusion_fields = ["accuracy_m", "completeness_m", "precision_05m", "recall_05m", "fscore_05m", "coverage"]
    for row in samples:
        if row["setting"] == "P-G":
            fused = fusion[row["method"], row["sample"]]
            for field in fusion_fields:
                row["fusion_" + field] = fused[field]
        if row["setting"].startswith("A"):
            row["scannet_split"] = split_name(row["sample"])
    extra = """variant scannet_split rotation_deg translation_deg auc_at_30_pct valid_pose_pairs
               gaussian_count median_total max_peak_allocated_gib median_depth_prior_generation_s
               median_fusion_evaluator_s median_forward median_camera_decode""".split()
    export_csv(dest / "samples.csv", samples, KEYS + QUALITY + extra + ["fusion_" + k for k in fusion_fields])
    for filename, source, fields in [
        ("frames", "metrics_per_target_or_frame", ["target", "frame"] + QUALITY),
        ("poses", "metrics_pose_pairs", ["frame_i", "frame_j", "rotation_deg", "translation_deg", "auc_contribution_pct"]),
        ("stages", "分项计时_逐样本", ["metric", "repeat_1_s", "repeat_2_s", "repeat_3_s", "median_s",
                                      "boundary_type", "measurement", "raw_keys", "source_views", "target_views"]),
        ("separate", "补充计时_逐次", ["stage", "repeat", "seconds"]),
    ]:
        records = read_csv(root / (source + ".csv"))
        if filename == "stages":
            fields.append("divisor")
            for entry in records:
                batch_total = (entry["setting"] in {"N2", "N6"}
                               and entry["metric"].endswith("_per_target_s")
                               and entry["raw_keys"] != "final_batch_render_per_target")
                entry["divisor"] = int(entry["target_views"]) if batch_total else 1
        export_csv(dest / (filename + ".csv"), records, KEYS + [k for k in fields if k in records[0]])
    timings = read_csv(root / "逐次计时.csv")
    for row in timings:
        row["run"] = {"正式": "reported", "MASt3R分项补测": "stage_rerun"}[row["run"]]
    export_csv(dest / "runs.csv", timings, list(timings[0]))
    config = json.loads((root / "正式评分配置.json").read_text(encoding="utf-8"))
    # Replace the earlier depth alignment with the protocol used in the final results.
    geom = config["panorama_geometry"]
    geom["scale_alignment"] = "Reference baseline divided by predicted baseline, once per sequence"
    geom["point_sampling"] = "Centroids of 0.02 m voxels in the first source camera frame"
    geom["reference_depth"] = "Radial depth in mm, frames 00 and 02"
    config["pose_aggregation"] = "Average pair contributions within a sample, then average samples"
    save_json(dest / "protocol.json", config)
    return dest


def package(dist):
    dest = dist / "data/records"
    files = [dist / "data/inputs.csv", dist / "data/results.csv",
             Path(__file__).with_name("verify.py"), Path(__file__).with_name("records.md")]
    files += [dest / name for name in (
        "configurations.csv", "settings.json", "protocol.json", "frames.csv", "poses.csv",
        "samples.csv", "runs.csv", "stages.csv", "separate.csv", "comparisons.csv", "proximity.csv")]
    with ZipFile(dist / "downloads/benchmark-records.zip", "w", ZIP_DEFLATED) as bundle:
        for path in files:
            bundle.write(path, "README.md" if path.name == "records.md" else path.name)


def summarize(root, results, dest):
    from verify import paired_comparisons, proximity_summary
    import numpy as np

    samples = read_csv(dest / "samples.csv")
    for row in results:
        if row["group"] == "A3":
            for split in SPLITS:
                values = [float(x["fscore_05m"]) for x in samples if x["setting"] == "A3"
                          and x["method"] == row["id"] and x["scannet_split"] == split]
                if len(values) != 4:
                    raise ValueError((row["id"], split))
                row[f"fscore_{split}_05m"] = mean(values)
        if row.get("median_depth_prior_generation_s") is not None:
            row["estimated_with_prior_s"] = row["median_total"] + row["median_depth_prior_generation_s"]

    # Export derived distances only. Camera matrices and imagery stay in the dataset.
    geometry = []
    for row in samples:
        if not row["setting"].startswith("A2-"):
            continue
        path = root / "详细运行记录/正式/runs" / row["setting"] / row["method"] / row["sample"]
        meta = json.loads((path / "inference_input.json").read_text(encoding="utf-8"))
        for target in meta["target"]:
            pose = np.array(target["c2w"])
            distances = []
            for source in meta["source"]:
                other = np.array(source["c2w"])
                a, b = pose[:3, 2], other[:3, 2]
                cos = np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b))
                distances.append((float(np.linalg.norm(pose[:3, 3] - other[:3, 3])),
                                  float(np.degrees(np.arccos(np.clip(cos, -1, 1)))),
                                  source["id"]))
            distance, angle, nearest = min(distances)
            gap = min(abs(int(target["id"]) - int(s["id"])) for s in meta["source"])
            geometry.append(dict(setting=row["setting"], sample=row["sample"], target=target["id"],
                                 nearest_by_center=nearest, frame_gap=gap, center_distance_m=distance,
                                 optical_axis_angle_deg=angle))
    proximity_summary(geometry)
    export_csv(dest / "proximity.csv", geometry, list(geometry[0]))
    comparisons = paired_comparisons(samples)
    export_csv(dest / "comparisons.csv", comparisons, list(comparisons[0]))
