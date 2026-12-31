# Undo Atlas

[Study website](https://harsh23kashyap.github.io/undo-atlas/)

An original tracked-operation filesystem prototype inspired by NaSh's discussion of selective undo conflicts. It pairs a native Python journal with an interactive snapshot reviewer.

The fixed suite runs 128 authored histories under four policies (512 actual temporary-filesystem executions). On 112 tracked histories per policy, adding read dependencies prevents 16 unsafe restores allowed by identity/version checking but also refuses 16 safe read-and-ignore cases. All policies miss the separate 16 untracked-ABA writer probes. Blocking is not recovery; no arbitrary-program sandbox or security guarantee is claimed.

## Reproduce

Python 3 and Node 22+ are sufficient. No model credentials, native extension, privileged settings or external services are required.

```sh
python3 study/controls.py
python3 study/check_seals.py
python3 study/check_results.py
python3 study/replay_check.py
node study/check_site.mjs
python3 -m http.server 4454 --directory website --bind 127.0.0.1
```

The native controls and fresh replay use only isolated TemporaryDirectory fixtures. `study/runner.py` writes first-result paths; do not run it over sealed results. Use an isolated checkout/directory for a new run. `study/replay_check.py` performs a fresh native execution and compares its semantic projection without overwriting the first raw records. OS device/inode numbers are deliberately excluded from that projection; raw first-run values remain saved.

## Application

Select a later-operation family, payload length, offset and policy. The four frames replay actual captured file states. Inspect file identities and versions, compare policy outcomes, and export a local review. The record checker can review a selected record or an exported review JSON. It uses recorded pre-undo facts and never consults the case's expected safety label. It changes no files.

A website record includes `pre_undo_operations`: the saved operations with the target's undone flag reset to its state immediately before the single recorded undo. The original raw operation record is retained separately. The projection checker verifies this normalization and compares 2,048 browser policy plans against native verdicts.

## Scope and provenance

Read `FINDINGS.md` and `study/PROTOCOL.md`. Commit d169f05 froze the implementation, cohort and independent oracle before execution. `FREEZE.json` and `FIRST_RESULTS.json` seal those inputs and first outputs. The seven-page NaSh paper was read in full; its authors are Bimal Raj Gyawali, Saikrishna Achalla, Konstantinos Kallas and Sam Kumar. This is our component implementation, not their released system or benchmark.

Only explicit tracked regular-file operations are supported. No full syscall interception, concurrent writers, crash/durability guarantee, external API rollback, metadata/directory/symlink restore, or target creation/deletion/rename is validated. The study evaluates one target overwrite and undo per history. The preservation oracle is authored for this finite suite; sizes/offsets do not represent independent natural samples. There is no runtime or generalization claim.
