import {
  policies,
  plan,
  errorCost,
  caseCounts,
  reviewExport,
} from "./engine.mjs";
const $ = (id) => document.getElementById(id),
  fmt = (n) =>
    new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n),
  names = {
    blind: "Blind restore",
    content: "Content check",
    version: "Identity/version",
    dependency: "Read dependency",
  },
  labels = {
    independent: "Independent write",
    overlap: "Later overwrite",
    aba: "Tracked ABA",
    derived: "Read and derive",
    "read-ignore": "Read and ignore",
    "rename-replace": "Replace identity",
    "hardlink-write": "Hard-link write",
    "untracked-aba": "Untracked writer",
  },
  notes = {
    independent:
      "A later operation changes y without reading x. Restoring x can preserve that independent work.",
    overlap:
      "A later writer changes x. Restoring the old version would overwrite that later intent.",
    aba: "A later writer changes x and returns it to the target bytes. Content matches, but a later write still happened.",
    derived:
      "A later operation reads x and derives y from it. Restoring only x leaves y inconsistent.",
    "read-ignore":
      "A later operation reads x but writes an independent value to y. The read edge is real; semantic dependence is not.",
    "rename-replace":
      "A new inode replaces x with identical bytes. The pathname and content match while identity changes.",
    "hardlink-write":
      "The later writer changes an alias of x. Both paths refer to the same native inode.",
    "untracked-aba":
      "Coverage probe: raw writes bypass the journal, then restore the target bytes. Every policy misses this later intent.",
  };
const frames = ["initial", "after_target", "pre_undo", "post_undo"],
  frameNames = ["Before", "Target edit", "Later operation", "Undo"];
let index,
  bundle,
  policy = "dependency",
  family = "derived",
  size = 64,
  seed = 0,
  frame = 2,
  timer = null,
  request = 0,
  undo = null,
  cache = new Map();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
reducedMotion.addEventListener("change", (event) => {
  if (event.matches) stop();
});
const storage = {
  get() {
    try {
      return localStorage.getItem("undo-atlas-note") || "";
    } catch {
      return "";
    }
  },
  set(v) {
    try {
      localStorage.setItem("undo-atlas-note", v);
      return true;
    } catch {
      return false;
    }
  },
};
function stop() {
  clearInterval(timer);
  timer = null;
  $("play").textContent = "Play four states";
  $("workspace").classList.remove("playing");
}
function button(label, fn, on) {
  const b = document.createElement("button");
  b.textContent = label;
  b.setAttribute("aria-pressed", on);
  b.onclick = fn;
  return b;
}
function controls() {
  for (const f of Object.keys(labels))
    $("families").append(
      button(
        labels[f],
        () => {
          family = f;
          load();
        },
        f === family,
      ),
    );
  for (const s of [8, 64, 256, 1024])
    $("sizes").append(
      button(
        String(s),
        () => {
          size = s;
          load();
        },
        s === size,
      ),
    );
  for (const p of policies)
    $("policies").append(
      button(
        names[p],
        () => {
          stop();
          policy = p;
          render();
        },
        p === policy,
      ),
    );
  frameNames.forEach((n, i) =>
    $("stages").append(
      button(
        n,
        () => {
          stop();
          frame = i;
          render();
        },
        i === frame,
      ),
    ),
  );
}
function pressed(id, values, value) {
  [...$(id).children].forEach((b, i) =>
    b.setAttribute("aria-pressed", values[i] === value),
  );
}
function overview() {
  $("overview").replaceChildren();
  for (const p of policies) {
    const r = index.summary.primary_tracked[p],
      row = document.createElement("div");
    row.className = "overview-row";
    const label = document.createElement("span");
    label.textContent = names[p];
    const value = document.createElement("span");
    value.textContent = `${r.unsafe_allowed} unsafe / ${r.safe_refused} safe refused`;
    row.append(label, value);
    const bar = document.createElement("div");
    bar.className = "outcome-bar";
    bar.setAttribute("aria-hidden", "true");
    const unsafe = document.createElement("span"),
      refused = document.createElement("span");
    unsafe.style.width = (100 * r.unsafe_allowed) / 112 + "%";
    refused.style.width = (100 * r.safe_refused) / 112 + "%";
    bar.append(unsafe, refused);
    row.append(bar);
    $("overview").append(row);
  }
}
async function load(retrying = false) {
  const retry = $("retry");
  if (retrying && retry.getAttribute("aria-disabled") === "true") return;
  if (retrying) retry.setAttribute("aria-disabled", "true");
  stop();
  bundle = null;
  frame = 2;
  const ticket = ++request;
  $("case-view").hidden = true;
  if (!retrying) retry.hidden = true;
  $("load-status").textContent = "Loading saved native record…";
  $("export").disabled = true;
  $("sample").disabled = true;
  $("cost-value").textContent = "Waiting for a verified history…";
  $("cost-description").textContent = "";
  $("cost-error").textContent = "";
  pressed("families", Object.keys(labels), family);
  pressed("sizes", [8, 64, 256, 1024], size);
  try {
    const meta = index.cases.find(
      (c) => c.family === family && c.size === size && c.seed === seed,
    );
    let data = cache.get(meta.id);
    if (!data) {
      const response = await fetch(`data/${meta.id}.json`);
      if (!response.ok) throw Error("HTTP " + response.status);
      const bytes = await response.arrayBuffer(),
        hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
          .map((x) => x.toString(16).padStart(2, "0"))
          .join("");
      if (hash !== meta.sha256)
        throw Error("Saved native record integrity check failed");
      data = JSON.parse(new TextDecoder().decode(bytes));
      cache.set(meta.id, data);
    }
    if (ticket !== request) return;
    bundle = data;
    $("case-view").hidden = false;
    $("load-status").textContent = "Saved native record verified";
    $("sample").disabled = false;
    $("export").disabled = false;
    render();
    if (document.activeElement === retry) $("seed").focus({ preventScroll: true });
    retry.hidden = true;
  } catch (e) {
    if (ticket !== request) return;
    $("load-status").textContent =
      "Could not load this record. Check the connection and retry. " +
      e.message;
    $("retry").hidden = false;
  } finally {
    if (retrying) retry.removeAttribute("aria-disabled");
  }
}
function selected() {
  return bundle.records.find((r) => r.policy === policy);
}
function render() {
  if (!bundle) return;
  const r = selected(),
    state = r[frames[frame]],
    verdict = r.verdict;
  pressed("policies", policies, policy);
  pressed("stages", [0, 1, 2, 3], frame);
  $("case-title").textContent = labels[family] + ", " + size + " bytes";
  $("family-note").textContent = notes[family];
  $("stage-caption").textContent =
    frameNames[frame] + " · frame " + (frame + 1) + " of 4";
  $("verdict").replaceChildren();
  const headline = document.createElement("strong");
  headline.textContent = verdict.allowed
    ? r.oracle_safe
      ? "Recorded restore completed"
      : "Restore allowed; preservation conflict"
    : r.oracle_safe
      ? "Undo refused; safe request blocked"
      : "Undo refused; conflict prevented";
  const reason = document.createElement("p");
  reason.textContent = verdict.reason;
  const ground = document.createElement("p");
  ground.className = "quiet";
  ground.textContent =
    "Expected preservation semantics: " +
    (r.oracle_safe
      ? "this request can be restored safely."
      : "this request should not silently restore the old bytes.");
  $("verdict").append(headline, reason, ground);
  $("files").replaceChildren();
  $("identity-table").replaceChildren();
  for (const [name, file] of Object.entries(state)) {
    const div = document.createElement("div");
    div.className = "file";
    const h = document.createElement("h4");
    h.textContent = name;
    const gen = document.createElement("span");
    gen.textContent = "v" + file.generation;
    h.append(gen);
    const content = document.createElement("div");
    content.className = "file-content";
    content.tabIndex = 0;
    content.setAttribute("role", "region");
    content.setAttribute("aria-label", `${name} captured file contents`);
    content.textContent = file.content;
    const p = document.createElement("p");
    p.textContent = `${file.identity} · ${file.bytes} bytes · SHA ${file.sha256.slice(0, 12)}`;
    div.append(h, content, p);
    $("files").append(div);
    const tr = document.createElement("tr");
    for (const v of [
      name,
      file.identity,
      file.generation,
      file.inode,
      file.bytes,
    ]) {
      const td = document.createElement("td");
      td.textContent = v;
      tr.append(td);
    }
    $("identity-table").append(tr);
  }
  const graph = $("dependency");
  graph.replaceChildren();
  const nodes = document.createElement("div");
  nodes.className = "nodes";
  for (const text of ["Target edit: writes x", "Later operation"]) {
    const span = document.createElement("span");
    span.textContent = text;
    nodes.append(span);
  }
  graph.append(nodes);
  const linked = r.pre_undo_operations[1].depends_on.includes(0);
  if (linked) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 360 58");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = '<path d="M18 29H338m-12-9 12 9-12 9"/>';
    graph.append(svg);
  }
  const edge = document.createElement("p");
  edge.textContent = linked
    ? "Traced read edge: the later operation read the target version of x. A conservative guard treats its writes as dependent."
    : "No traced read edge from the target. This does not prove that all effects were observed.";
  graph.append(edge);
  $("record-id").textContent =
    "Native record: " +
    r.case_id +
    " / " +
    policy +
    ". Display uses logical identities; raw inode values are OS-specific.";
  $("case-table").replaceChildren();
  for (const item of bundle.records) {
    const tr = document.createElement("tr");
    const result = item.verdict.allowed
      ? item.oracle_safe
        ? "Safe restore completed"
        : "Unsafe restore allowed"
      : item.oracle_safe
        ? "Safe restore refused"
        : "Unsafe restore refused";
    for (const v of [
      names[item.policy],
      item.verdict.allowed ? "Allow" : "Refuse",
      result,
    ]) {
      const td = document.createElement("td");
      td.textContent = v;
      tr.append(td);
    }
    $("case-table").append(tr);
  }
  updateCost();
}
function weights() {
  return ["unsafe-weight", "refusal-weight"].map((id) =>
    $(id).value.trim() === "" ? NaN : Number($(id).value),
  );
}
function counts() {
  return $("scope").value === "case"
    ? caseCounts(bundle.records)
    : index.summary[$("scope").value];
}
function updateCost() {
  if (!bundle) return;
  try {
    const [a, b] = weights(),
      c = errorCost(counts(), a, b);
    $("cost-error").textContent = "";
    $("cost-value").textContent =
      (c.delta > 0 ? "+" : "") + fmt(c.delta) + " weighted error units";
    $("cost-description").textContent =
      "Read dependency minus identity/version. " +
      (c.delta < 0
        ? "Dependency has lower error cost under these assumptions."
        : c.delta > 0
          ? "Dependency has higher error cost under these assumptions."
          : "The two policies tie under these assumptions.");
    $("export").disabled = false;
  } catch (e) {
    $("cost-error").textContent = e.message;
    $("cost-value").textContent = "No valid comparison";
    $("cost-description").textContent = "";
    $("export").disabled = true;
  }
}
function open() {
  $("workspace").hidden = false;
  $("open-desk").setAttribute("aria-expanded", "true");
  $("workspace").scrollIntoView();
  $("workspace").focus();
}
$("open-desk").onclick = open;
document.querySelector(".skip").onclick = (e) => {
  e.preventDefault();
  open();
};
$("close-desk").onclick = () => {
  stop();
  $("workspace").hidden = true;
  $("open-desk").setAttribute("aria-expanded", "false");
  $("open-desk").focus();
};
$("seed").onchange = () => {
  seed = Number($("seed").value);
  load();
};
$("retry").onclick = () => load(true);
$("next").onclick = () => {
  stop();
  frame = (frame + 1) % 4;
  render();
};
$("reset").onclick = () => {
  stop();
  frame = 0;
  render();
};
$("play").onclick = () => {
  if (timer) {
    stop();
    return;
  }
  if (reducedMotion.matches) {
    $("load-status").textContent =
      "Reduced motion: use the four frame buttons for static review.";
    return;
  }
  frame = 0;
  render();
  $("workspace").classList.add("playing");
  $("play").textContent = "Pause";
  timer = setInterval(() => {
    if (frame >= 3) {
      stop();
      return;
    }
    frame++;
    render();
  }, 900);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
new IntersectionObserver((entries) => {
  if (entries.some((e) => !e.isIntersecting)) stop();
}).observe($("files"));
for (const id of ["unsafe-weight", "refusal-weight"])
  $(id).oninput = updateCost;
$("scope").onchange = updateCost;
$("sample").onclick = () => {
  if (!bundle) return;
  $("journal-input").value = JSON.stringify(selected(), null, 2);
  $("import-status").textContent =
    "Current pre-undo record loaded. Choose Check record.";
};
$("inspect-record").onclick = () => {
  $("import-result").replaceChildren();
  try {
    if (!$("journal-input").value.trim())
      throw Error("Paste a journal record or load the current example.");
    const input = JSON.parse($("journal-input").value);
    const r = input.selected_record || input;
    for (const p of policies) {
      const decision = plan(r, p),
        line = document.createElement("p");
      line.textContent =
        names[p] +
        ": " +
        (decision.allowed ? "Allow" : "Refuse") +
        ". " +
        decision.reason;
      $("import-result").append(line);
    }
    $("import-status").textContent =
      "Snapshot policy review complete. No files were changed.";
  } catch (e) {
    $("import-status").textContent =
      "Record could not be checked: " + e.message;
  }
};
$("clear-import").onclick = () => {
  $("journal-input").value = "";
  $("import-result").replaceChildren();
  $("import-status").textContent = "Record cleared.";
};
$("note").value = storage.get();
function save() {
  $("note-status").textContent = storage.set($("note").value)
    ? "Note saved in this browser."
    : "Browser storage is unavailable. Export the review to keep your note.";
}
$("save-note").onclick = save;
$("clear-note").onclick = () => {
  undo = $("note").value;
  $("undo-note").disabled = false;
  $("note").value = "";
  save();
};
$("undo-note").onclick = () => {
  if (undo === null) return;
  $("note").value = undo;
  undo = null;
  $("undo-note").disabled = true;
  save();
};
$("edit-note").onclick = () => {
  stop();
  $("editor-note").value = $("note").value;
  $("ui-editor-modal").showModal();
};
$("apply-note").onclick = () => {
  undo = $("note").value;
  $("undo-note").disabled = false;
  $("note").value = $("editor-note").value;
  save();
};
$("export").onclick = () => {
  try {
    const [a, b] = weights();
    const payload = reviewExport(
      bundle,
      policy,
      frame,
      $("note").value,
      $("scope").value,
      counts(),
      a,
      b,
    );
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2) + "\n"], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "undo-review-" + bundle.case.id + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    $("note-status").textContent = "Review JSON exported.";
  } catch (e) {
    $("note-status").textContent = e.message;
  }
};
$("theme").onclick = () => {
  const light = document.documentElement.dataset.theme !== "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  $("theme").setAttribute("aria-pressed", light);
  $("theme").textContent = light ? "Dark view" : "Light view";
};
$("text-size").onclick = () => {
  const large =
    document.documentElement.style.getPropertyValue("--font-scale") !== "1.2";
  document.documentElement.style.setProperty(
    "--font-scale",
    large ? "1.2" : "1",
  );
  $("text-size").textContent = large ? "Reset text" : "Larger text";
  $("text-size").setAttribute(
    "aria-label",
    large ? "Reset text" : "Larger text",
  );
};
try {
  const response = await fetch("data/index.json");
  if (!response.ok) throw Error("HTTP " + response.status);
  index = await response.json();
  controls();
  overview();
  await load();
} catch (e) {
  $("load-status").textContent =
    "The study index could not load. Reload to retry. " + e.message;
}
