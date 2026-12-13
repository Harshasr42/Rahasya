// T5 extraction eval (docs/TRUST-FAMILY-PLAN.md). Uses the app's own provider, prompt, mapping and allergen code.
//   node scripts/eval-extract.mjs plan
//       Free. Checks testdata/labels/truth.json and the photos; prints the exact number of model calls a run makes.
//   node --env-file=.env.local scripts/eval-extract.mjs run --paid-ok [--only id,id]
//       PAID, owner OK only. One model call per packet, no second reads. Stores each output (never image bytes) in
//       testdata/labels/runs/<runId>/, then scores.
//   node scripts/eval-extract.mjs score [runId]
//       Free, offline. Scores stored outputs (latest run by default) and writes docs/EXTRACTION-ACCURACY.md.
import { register } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

register("./ts-hooks.mjs", import.meta.url);
const { TruthFileZ } = await import("../src/eval/truth.ts");
const { scorePacket, summarize, renderReport } = await import("../src/eval/score.ts");
const { checkUpload } = await import("../src/lib/upload.ts");

// EVAL_LABELS_DIR: another gold-set folder (for testing the script); its report is written there, not in docs/.
const LABELS = process.env.EVAL_LABELS_DIR ? pathToFileURL(`${process.env.EVAL_LABELS_DIR.replace(/[\\/]$/, "")}/`) : new URL("../testdata/labels/", import.meta.url);
const RUNS = new URL("runs/", LABELS);
const REPORT = process.env.EVAL_LABELS_DIR ? new URL("EXTRACTION-ACCURACY.md", LABELS) : new URL("../docs/EXTRACTION-ACCURACY.md", import.meta.url);
const SLOTS = [["nutrition", true], ["ingredients", false], ["front", false]];
const EXT = ["jpg", "jpeg", "png", "webp"];

const die = (msg) => {
  console.error(`eval-extract: ${msg}`);
  process.exit(1);
};
const readJson = (url) => {
  try {
    return JSON.parse(readFileSync(url, "utf8"));
  } catch (e) {
    die(`cannot read ${fileURLToPath(url)}: ${e instanceof Error ? e.message : e}`);
  }
};

function loadTruth() {
  const parsed = TruthFileZ.safeParse(readJson(new URL("truth.json", LABELS)));
  if (!parsed.success) die(`truth.json is invalid:\n${parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`);
  return parsed.data;
}

/** The packet's photos, checked exactly like /api/extract checks an upload. */
function photosOf(id) {
  const images = [];
  const problems = [];
  for (const [slot, required] of SLOTS) {
    const file = EXT.map((e) => new URL(`${id}/${slot}.${e}`, LABELS)).find((u) => existsSync(u));
    if (!file) {
      if (required) problems.push(`${id}: no ${slot} photo (${slot}.jpg/png/webp)`);
      continue;
    }
    const bytes = new Uint8Array(readFileSync(file));
    const check = checkUpload(bytes);
    if (!check.ok) problems.push(`${id}/${slot}: refused by the upload check (${check.code})`);
    else images.push({ slot, bytes, type: check.type });
  }
  return { images, problems };
}

function prepare(only) {
  const truth = loadTruth();
  const packets = only ? truth.packets.filter((p) => only.includes(p.id)) : truth.packets;
  if (only && packets.length !== only.length) die(`--only names a packet that is not in truth.json`);
  const withPhotos = packets.map((p) => ({ truth: p, ...photosOf(p.id) }));
  const problems = withPhotos.flatMap((p) => p.problems);
  return { packets: withPhotos, problems };
}

async function plan(only) {
  const { packets, problems } = prepare(only);
  const { extractProvider } = await import("../src/lib/extractor.ts");
  const provider = extractProvider() ?? "none configured";
  const photos = packets.reduce((a, p) => a + p.images.length, 0);
  console.log(`Packets: ${packets.length} (release gate needs ≥ 30). Photos: ${photos}.`);
  console.log(`Provider in this environment: ${provider}.`);
  console.log(`A run makes exactly ${packets.length} model calls (one per packet, all photos of a packet in that one call, no second reads).`);
  if (provider === "gemini") console.log("Note: the Gemini provider retries an overloaded or timed-out call on the next model, up to 4 attempts per packet.");
  if (problems.length) die(`fix these before a run:\n  ${problems.join("\n  ")}`);
  console.log("Ready. Nothing was sent anywhere.");
}

async function run(only) {
  if (!process.argv.includes("--paid-ok")) die("a run is a PAID model call per packet. Re-run with --paid-ok only after the owner's explicit OK.");
  const { packets, problems } = prepare(only);
  if (problems.length) die(`fix these first (run "plan"):\n  ${problems.join("\n  ")}`);
  if (!packets.length) die("truth.json has no packets.");
  const { extractLabel, extractModel, extractProvider } = await import("../src/lib/extractor.ts");
  const { PROMPT_VERSION, PROMPT_HASH } = await import("../src/lib/extractPrompt.ts");
  if (!extractProvider()) die("no provider key in the environment (use node --env-file=.env.local).");
  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = new URL(`${runId}/`, RUNS);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL("meta.json", dir), JSON.stringify({ runId, provider: extractProvider(), model: extractModel(), promptVersion: PROMPT_VERSION, promptHash: PROMPT_HASH, calls: packets.length }, null, 1));
  for (const [i, p] of packets.entries()) {
    const started = Date.now();
    let result;
    try {
      result = await extractLabel(p.images);
    } catch (e) {
      result = { ok: false, reason: `exception: ${e instanceof Error ? e.message : e}` };
    }
    const call = { id: p.truth.id, ms: Date.now() - started, ...result };
    writeFileSync(new URL(`${p.truth.id}.json`, dir), JSON.stringify(call, null, 1));
    console.log(`${i + 1}/${packets.length} ${p.truth.id}: ${result.ok ? "read" : result.reason} (${call.ms} ms)`);
  }
  score(runId);
}

function score(runId) {
  if (!existsSync(RUNS)) die("no stored runs yet (testdata/labels/runs/ is empty).");
  const id = runId ?? readdirSync(RUNS).filter((d) => existsSync(new URL(`${d}/meta.json`, RUNS))).sort().at(-1);
  if (!id || !/^[\w-]+$/.test(id) || !existsSync(new URL(`${id}/meta.json`, RUNS))) die(`run "${runId ?? ""}" not found.`);
  const dir = new URL(`${id}/`, RUNS);
  const meta = readJson(new URL("meta.json", dir));
  const truth = loadTruth();
  const stored = truth.packets.filter((p) => existsSync(new URL(`${p.id}.json`, dir)));
  if (!stored.length) die(`run ${id} has no outputs for the packets in truth.json.`);
  const scores = stored.map((p) => scorePacket(p, readJson(new URL(`${p.id}.json`, dir))));
  const summary = summarize(scores);
  writeFileSync(REPORT, renderReport({ ...meta, runId: id, calls: meta.calls ?? stored.length }, summary, scores));
  console.log(`Scored ${scores.length} packets from run ${id}. Gate: ${summary.gate.pass ? "PASS" : "FAIL"}. Report: ${fileURLToPath(REPORT)}`);
}

const [mode, arg] = process.argv.slice(2);
const onlyIdx = process.argv.indexOf("--only");
const only = onlyIdx > 0 ? (process.argv[onlyIdx + 1] ?? "").split(",").filter(Boolean) : null;
if (mode === "plan") await plan(only);
else if (mode === "run") await run(only);
else if (mode === "score") score(arg && !arg.startsWith("--") ? arg : undefined);
else die("usage: plan | run --paid-ok [--only id,id] | score [runId]");
