// Static-demo build: Next.js `output: "export"` cannot include dynamic API
// routes, so the api directory is set aside for the duration of the build.
// Output lands in ./out with the GitHub Pages base path baked in.
// The build command is a fixed literal (no user input reaches the shell).

import { execSync } from "node:child_process";
import { existsSync, renameSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const API = fileURLToPath(new URL("../app/api", import.meta.url));
const TMP = fileURLToPath(new URL("../_api_off", import.meta.url)); // outside app/ so Next ignores it
const NEXT_DIR = fileURLToPath(new URL("../.next", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));

const hadApi = existsSync(API);
if (hadApi) renameSync(API, TMP);
try {
  rmSync(NEXT_DIR, { recursive: true, force: true });
  execSync("npx next build", {
    stdio: "inherit",
    cwd: ROOT,
    env: {
      ...process.env,
      NEXT_OUTPUT: "export",
      NEXT_PUBLIC_STATIC: "1",
      NEXT_PUBLIC_BASE_PATH: process.env.NEXT_PUBLIC_BASE_PATH ?? "/veltora-console",
    },
  });
} finally {
  if (hadApi) renameSync(TMP, API);
}
console.log("\nStatic demo exported to ./out");
