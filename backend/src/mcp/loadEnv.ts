import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Claude Desktop starts the MCP server from an unknown folder, so the usual "read .env from the
// current folder" does not work. We load backend/.env by its location relative to THIS file
// (src/mcp/loadEnv.ts and dist/mcp/loadEnv.js are both two levels below backend/).
//
// Values already set (for example MCP_API_KEY from the Claude Desktop config) always win:
// dotenv never overwrites an existing environment variable.
// `quiet` stops dotenv from printing a banner (stdout must stay clean, see stdioSafety.ts).

const backendFolder = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

config({ path: resolve(backendFolder, ".env"), quiet: true });
