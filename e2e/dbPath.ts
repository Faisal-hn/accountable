import os from "node:os";
import path from "node:path";

/** Shared e2e SQLite path (Playwright config and unlink checks). */
export const E2E_DB_PATH = path.join(os.tmpdir(), "accountable-e2e.db");
