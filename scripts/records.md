# Benchmark records for Feed-Forward 3D Scene Reconstruction: A Survey

These are the measured configurations in Section 5.5. The files support numerical checks of supplementary Tables S7–S10 and the paired comparisons in main Table 5. They contain scores and derived measurements. Running the original models separately requires the datasets, model weights, model implementations and the corresponding inference adapters.

## Verify the published numbers

Extract the ZIP. In the extracted directory, use Python 3.10 or later and NumPy.

    python -m pip install numpy
    python verify.py

The program reads local files and prints the four paired comparisons, viewpoint proximity statistics and a verification count. It raises an error if the tables disagree. The recorded measurements are the input to this check. It does not download or execute any model. The static website checkout supports the same check with `python scripts/verify.py dist/data`.

## Join the tables

Read method and sample identifiers as strings. Preserve leading zeros, including panorama IDs and frame indices. Join most files on (setting, method, sample). In results.csv, use id for method and the portion of group before the first colon for setting. The optional suffix distinguishes camera conditions or projection modes. A blank cell indicates a metric that is unavailable or inapplicable.

| File | Contents |
|---|---|
| configurations.csv | 77 configurations. Input conditions, source size, evaluation domain, author link, code commit, checkpoint names and SHA-256 values in matching order separated by “ \| ”, runtime versions and parameter counts. |
| settings.json | Recorded inference options and file fingerprints. Nine configurations have no separate option block. Their adapter, commit, checkpoint and runtime identifiers are recorded. Preset dimensions are model settings. The input manifest determines the frames actually used. |
| protocol.json | Scoring parameters, with the final baseline-based depth scaling for Matterport3D. |
| inputs.csv | 1,025 source and target frame lists. Reference baselines are in metres. |
| results.csv | 77 aggregates. Each configuration has equal sample weights. |
| samples.csv | 1,025 scored method–sample records. Includes DTU valid fractions, surface and pose metrics, image scores, Gaussian counts, ScanNet splits, per-sample time medians and peak memory maxima. |
| frames.csv | 3,752 image or frame scores. Geometry uses frame. Synthesis uses target. |
| poses.csv | 452 relative pose pairs, including rotation and translation-direction errors in degrees and the AUC contribution in percent. |
| runs.csv | 3,075 primary trials (reported) and 24 MASt3R timing-only trials (stage_rerun). Time fields are in seconds. Peak allocation is in GiB. Stage columns can overlap. |
| stages.csv | Three timings and their median for each of 798 sample–stage records across 21 configurations. For each repeat, combine the runs.csv columns in raw_keys and divide by divisor to reproduce the stage timing. The verifier checks this before taking medians. |
| separate.csv | 765 measurements of DTU depth fusion and 30 of UniK3D prior generation, timed outside the reported totals. |
| proximity.csv | Closest input by camera center, its Euclidean distance and optical-axis angle, plus the independently computed nearest frame-index gap for each of 32 targets at each FreeSplat input count. |
| comparisons.csv | Four paired contrasts. Differences are A minus B. Negative favors A for DTU error and positive favors A for PSNR or WS-PSNR. |

## Evaluation units and timing

- G covers 15 DTU scans. Sample spacing is 0.2 mm, the bounding-box margin is 60 mm, and directional means retain distances below 20 mm. Overall is the mean of the two directional means. The valid fractions report the effect of filtering. Evaluator-side depth fusion is timed separately for 17 depth pipelines. SparseNeuS and Fus3D have no separate depth-fusion stage.
- N2 and N6 use the same 20 RealEstate10K clips with eight held-out targets per clip. Average per-image scores first, including PSNR in dB. A2-3 and A2-10 use the same eight ScanNet windows and the same four targets per window. P-NVS uses ten Matterport3D sequences with source frames 00 and 02 and target frame 01. Each face of the perspective adaptation has a 90-degree field of view.
- A3 uses three ScanNet inputs. Fit one similarity transform on valid correspondences of the first frame. Average the aligned scores for frames two and three. Split means use the official ScanNet train and validation lists, four scans each. Both are descriptive. Training exposure to individual scans is unresolved.
- P-G uses reference baseline divided by predicted baseline, shared between source views. Depth scores average the two aligned frames per sequence. Fusion metrics use the two clouds in the first frame with 2 cm voxel centroids. These are sequence-level scores. The common 2 m reference motion makes pose AUC a diagnostic only.
- For each valid pose pair, use the larger of rotation and translation-direction errors in degrees. Its contribution is 100 × max(0, 1 − error / 30). Average over three pairs per A3 window or one pair per P-G sequence, then average over samples.
- Accuracy and completeness use the units in the column suffix. F-scores are fractions at 5 cm. Parameter counts and Gaussian counts are in units. The website converts these to percent, millions and thousands where indicated.
- For each sample, take the median total time and maximum peak GPU allocation over three reported trials. Average those summaries across samples. DUSt3R, MASt3R and Pow3R include alignment. MASt3R component timings use a separate run. ReSplat refinement includes its intermediate renders. For CylinderSplat the estimated combined time sums separately measured unrounded means. Keep offline prior parameters separate.
- The paired bootstrap sorts sample IDs, initializes NumPy default_rng(2026) per contrast, samples the paired differences with replacement 100,000 times at the original sample size, and uses the linear 2.5th and 97.5th percentiles of the means. Intervals are exploratory and unadjusted for multiple comparisons.

The verification starts from the recorded frame or point-cloud scores, pose errors, timing trials and parameter manifests. It checks their aggregation and internal consistency. It cannot verify the network predictions or the point-cloud scoring implementation from raw inputs.
