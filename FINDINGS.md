# Undo conflicts need more than unchanged bytes

An original instrumented filesystem prototype based on NaSh §3.2/§4.2. It is not the authors’ implementation or a complete shell sandbox. Protocol d169f05 preceded all cohort execution. The source paper is [NaSh, arXiv 2506.13028v1](https://arxiv.org/abs/2506.13028v1), by Bimal Raj Gyawali, Saikrishna Achalla, Konstantinos Kallas and Sam Kumar.

| Primary 112 tracked histories, per policy | Unsafe restores allowed | Safe restores refused | Safe restores completed |
|---|---:|---:|---:|
| Blind restore |80|0|32|
| Content check |48|0|32|
| Identity/version |16|0|32|
| Read dependency |0|16|16|

The primary endpoint improves by 16 unsafe restores versus identity/version checking. That gain costs 16 additional safe refusals. The dependency guard blocks 96/112 requests, so zero unsafe restores must not be described as 112 successful recoveries. It safely restores only 16 independent histories; 16 read-and-ignore histories are false alarms.

The 16 untracked-ABA histories are a separate coverage probe. Every policy permits all 16 unsafe restores. Restoring original bytes after an unobserved writer changes and restores a file can destroy that writer’s later intent. Full write interception is an assumption, not a property supplied by this prototype.

## What was executed

Eight authored families × four payload lengths × four deterministic content offsets = 128 histories. Four fresh native temporary directories per history = 512 filesystem executions. The seven tracked families test independent writes, conflicting overwrite, ABA, derived output, read-and-ignore, atomic replacement and hard-link alias writes. The eighth family bypasses tracing intentionally. Sizes and offsets are controlled variations, not independent natural workload samples. There is no population CI or speed claim.

The target edit overwrites an existing x file. All effects occur on actual regular files under fresh TemporaryDirectory roots. OS reads/writes, replacement and hard-link operations were executed. Saved states include content, hash, size, logical identity, tracked generation and raw device/inode evidence. A separate oracle does not import the journal; it checks all 512 file trees and verdicts, including broken derived-file invariants and alias equality. Fresh-process replay matches all deterministic semantic records; raw device/inode numbers vary and are excluded from that comparison. First raw outputs remain sealed.

## Why the policies differ

Content comparison sees matching bytes and misses tracked ABA or same-content replacement. Per-inode generations detect traced ABA and hard-link writes; identity checks detect path replacement. These still do not detect a later program that read x and produced y without rewriting x. The dependency prototype tracks reads to the latest observed writer and refuses undo when a later dependent operation has surviving writes. Read-and-ignore creates the same conservative edge even though y is independent of x, explaining the false refusals.

Ground truth encodes explicit preservation semantics: independent/read-ignore histories allow restoring x and preserving y; later conflicting writes/replacements must not be silently overwritten; a derived y must stay consistent with x. These semantics are authored for the suite, not universal definitions of transactional correctness.

## Boundaries

No FUSE/kernel interception, arbitrary command sandbox, external API rollback, general program analysis, concurrent writer protection, crash recovery, durable journal, metadata/directory/symlink restoration or target creation/deletion/rename is implemented. Only one target undo is evaluated per history. Blocking is not recovery. Traced reads over-approximate semantic dependence; untraced writes break version assumptions. The prototype makes no new security guarantee for untrusted programs and uses no model calls.

The application will replay these native observations, expose the conflict graph and let a reviewer compare an undo decision. New interactions in the browser are review operations, not real filesystem mutations.
