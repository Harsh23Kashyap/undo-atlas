export const policies = ["blind", "content", "version", "dependency"];
export function validateRecord(r) {
  if (
    !r ||
    typeof r !== "object" ||
    !r.pre_undo ||
    !Array.isArray(r.pre_undo_operations)
  )
    throw Error("Use a record with pre_undo and pre_undo_operations.");
  const ops = r.pre_undo_operations;
  if (
    !ops.length ||
    ops.length > 1000 ||
    !Array.isArray(ops[0].writes) ||
    ops[0].writes.length !== 1
  )
    throw Error("The target must contain exactly one recorded overwrite.");
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (
      op.id !== i ||
      !Array.isArray(op.depends_on) ||
      !Array.isArray(op.writes) ||
      op.depends_on.some((d) => !Number.isInteger(d) || d < 0 || d >= i)
    )
      throw Error(
        "Operation IDs and dependencies must form a forward history.",
      );
  }
  const change = ops[0].writes[0];
  if (typeof change.file !== "string" || !change.before || !change.after)
    throw Error(
      "A before/after record for an existing target file is required.",
    );
  for (const state of [
    change.before,
    change.after,
    r.pre_undo[change.file],
  ].filter(Boolean))
    if (
      typeof state.content !== "string" ||
      state.content.length > 250000 ||
      typeof state.identity !== "string" ||
      !Number.isInteger(state.generation) ||
      state.generation < 0
    )
      throw Error(
        "File states need content, identity and a non-negative generation.",
      );
  return r;
}
export function plan(r, policy) {
  validateRecord(r);
  if (!policies.includes(policy)) throw Error("Unknown policy.");
  const ops = r.pre_undo_operations,
    target = ops[0],
    change = target.writes[0],
    after = change.after,
    now = r.pre_undo[change.file];
  if (target.undone)
    return { allowed: false, reason: "Operation already undone" };
  if (policy === "blind") return { allowed: true, reason: "Blind restore" };
  if (!now || now.content !== after.content)
    return {
      allowed: false,
      reason: "Current content differs from recorded post-state",
    };
  if (policy === "content")
    return { allowed: true, reason: "Current content matches" };
  if (now.identity !== after.identity || now.generation !== after.generation)
    return {
      allowed: false,
      reason: "File identity or tracked generation changed",
    };
  if (policy === "version")
    return { allowed: true, reason: "Identity and tracked generation match" };
  const descendants = new Set([0]);
  for (const op of ops.slice(1))
    if (op.depends_on.some((i) => descendants.has(i))) {
      descendants.add(op.id);
      if (op.writes.length && !op.undone)
        return {
          allowed: false,
          reason: "Later traced reader has surviving writes",
        };
    }
  return { allowed: true, reason: "No later traced write dependency found" };
}
export function errorCost(counts, unsafeWeight, refusalWeight) {
  if (
    [unsafeWeight, refusalWeight].some(
      (x) => !Number.isFinite(x) || x < 0 || x > 1e6,
    )
  )
    throw Error("Use finite weights from 0 to 1,000,000.");
  const costs = Object.fromEntries(
    policies.map((p) => [
      p,
      counts[p].unsafe_allowed * unsafeWeight +
        counts[p].safe_refused * refusalWeight,
    ]),
  );
  return { costs, delta: costs.dependency - costs.version };
}
export function caseCounts(records) {
  return Object.fromEntries(
    records.map((r) => [
      r.policy,
      {
        unsafe_allowed: Number(r.verdict.allowed && !r.oracle_safe),
        safe_refused: Number(!r.verdict.allowed && r.oracle_safe),
      },
    ]),
  );
}
export function reviewExport(
  bundle,
  policy,
  frame,
  note,
  scope,
  counts,
  unsafeWeight,
  refusalWeight,
) {
  const record = bundle.records.find((r) => r.policy === policy);
  return {
    format: "undo-atlas-review-v1",
    case: bundle.case,
    selected_record: record,
    review: {
      policy,
      frame,
      note,
      scope,
      unsafeWeight,
      refusalWeight,
      cost: errorCost(counts, unsafeWeight, refusalWeight),
      snapshot_plan: plan(record, policy),
    },
    limits:
      "Saved native component experiment. Refusal is not recovery. No arbitrary-program interception or concurrent/crash protection.",
  };
}
