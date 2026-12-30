# Feed-Forward 3D Scene Reconstruction — Survey Companion

An English-language static companion for the survey. View-indexed prediction
and the three non-view-indexed mechanisms organize the 63 methods measured in
Section 5.5. The companion also includes 42 dataset entries and 77 measured
configurations.

## Run locally

From this checkout:

    python -m http.server 8127 --directory dist

Open http://localhost:8127. The site uses browser-native HTML, CSS and JavaScript
with no build step.

## Updating the companion

The timeline contains 97 methods. The benchmark covers 63 methods, 77 configurations and 53 evaluation samples reused across configurations. The reference page combines 134 main and 267 supplemental references, with 87 works in both.

After compiling the English main article and supplement, run the following from the project root using Python with pylatexenc installed.

    python scripts/sync_csur.py PATH_TO_ENGLISH_PROJECT

The exporter reads the two aux files and the shared bibliography. It updates citations, chapter links, method details, and Figure 2 and Figure 7 downloads. M and S denote the main and supplementary bibliographies. Numeric URL fragments are permanent keys defined in scripts/reference-ids.json. Keep this file across updates. The interactive timeline retains independent display coordinates. Check it manually if the set of methods changes. The older single-manuscript exporters are kept for historical use only.

## Reproduce reported aggregates

Download the [benchmark records](https://ff3d-reconstruction.github.io/downloads/benchmark-records.zip) or use this checkout with Python 3.10+ and NumPy. Run the following from the site root.

    python scripts/verify.py dist/data

The [record guide](scripts/records.md) documents file joins, aggregation, alignment and uncertainty. The verification works offline. Rebuilding the public records from the local experiment archive requires NumPy and PyYAML. The export command above regenerates the numerical bundle together with the result table.

The result summary represents the measured runs in §5.5. A plus sign joins
mechanism codes when multiple branches contribute. F-scores are stored as
fractions, AUC values as percentages, times in seconds, and parameter counts as
counts. Click “Download this setup” for a CSV in the same units as the result table.
The exported project does not need the full survey workspace to run.

## Static hosting

The [published companion website](https://ff3d-reconstruction.github.io/) is served from the `gh-pages` branch.

Use dist as the publishing directory. For GitHub Pages, publish the dist contents
from a dedicated branch or upload this directory with the official Pages actions.
The site uses relative URLs. Replace the working title-only BibTeX with the final
author and publication record when it becomes available.

## License and attribution

The MIT license covers the website implementation. The survey diagrams, factual
measurement summary and cited third-party material keep their respective
provenance. See ATTRIBUTION.md for details.

DeepSeek drafted the table filter, sort, and CSV-export helper, which is integrated
and checked as dist/table-tools.mjs.
