// pg_dump the local Docker database to backups/sph-<timestamp>.sql.
// Run before every merge to main: `pnpm db:backup`.
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const dir = "backups";
const file = join(dir, `sph-${stamp}.sql`);

mkdirSync(dir, { recursive: true });
const out = createWriteStream(file);

const dump = spawn(
  "docker",
  [
    "compose",
    "exec",
    "-T",
    "db",
    "pg_dump",
    "-U",
    "sph",
    "-d",
    "school_performance_hub",
    "--no-owner",
  ],
  { stdio: ["ignore", "pipe", "inherit"] },
);

dump.stdout.pipe(out);

dump.on("error", (err) => {
  console.error(`Backup failed: ${err.message}. Is Docker running (pnpm db:up)?`);
  out.close(() => rmSync(file, { force: true }));
  process.exit(1);
});

dump.on("close", (code) => {
  out.close(() => {
    if (code !== 0) {
      rmSync(file, { force: true });
      console.error(`Backup failed: pg_dump exited with code ${code}.`);
      process.exit(code ?? 1);
    }
    console.log(`Backup written to ${file} (${statSync(file).size} bytes)`);
  });
});
