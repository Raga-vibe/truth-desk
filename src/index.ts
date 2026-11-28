import { loadConfig } from "./config.js";
import { Library, loadFixtures } from "./library.js";
import { startServer } from "./server.js";
import { processNote } from "./verdict.js";

const config = loadConfig(process.env);
const lib = new Library(config.dataDir, config.verdictsDir);
const command = process.argv[2] ?? "run";

if (command === "serve") {
  startServer(lib, config);
} else if (command === "run") {
  // One run per fixture (cap: 1 note per run). Mock mode, no keys, no network.
  const fixtures = loadFixtures(config.fixturesDir);
  let filed = 0;
  let skipped = 0;
  let failed = 0;
  for (const fixture of fixtures) {
    const result = await processNote(lib, config, fixture);
    filed += result.filed;
    skipped += result.skipped;
    failed += result.failed;
    for (const v of result.verdicts) {
      const mark = v.verdict === fixture.expectedVerdict ? "expected" : `EXPECTED ${fixture.expectedVerdict}`;
      console.log(`run ${result.runId}: ${fixture.id} -> ${v.verdict} (${mark})`);
    }
    for (const e of result.errors) console.error(`run ${result.runId}: ${e}`);
  }
  console.log(`done: ${filed} filed, ${skipped} skipped, ${failed} failed, ${fixtures.length} fixtures`);
} else {
  console.error(`unknown command: ${command} (use run or serve)`);
  process.exit(1);
}
