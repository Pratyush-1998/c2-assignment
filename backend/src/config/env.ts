import "dotenv/config";

// This file is the ONLY place that reads process.env.
// Everything else imports the typed `env` object below.

function getString(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.trim() !== "" ? value : fallback;
}

function getPort(name: string, fallback: number): number {
  const raw = getString(name, String(fallback));
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid ${name}: "${raw}" is not a valid port number`);
  }
  return port;
}

function getPositiveInteger(name: string, fallback: number): number {
  const raw = getString(name, String(fallback));
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Invalid ${name}: "${raw}" is not a whole number of at least 1`);
  }
  return value;
}

// API keys are secrets, so there is NO default value in the code.
// Locally they come from backend/.env (copied from .env.example, which holds DEMO keys only).
// Error messages mention the variable NAME, never the value.
function getApiKey(name: string, nodeEnv: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing ${name}. Copy backend/.env.example to backend/.env to get local demo keys.`);
  }
  if (value.length < 16) {
    throw new Error(`${name} must be at least 16 characters long`);
  }
  if (nodeEnv === "production" && value.startsWith("demo-")) {
    throw new Error(`${name} is a demo key and must not be used in production`);
  }

  return value;
}

function getLoginPasscode(name: string, nodeEnv: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing ${name}. Copy backend/.env.example to backend/.env for demo login passcodes.`);
  }
  if (value.length < 8) {
    throw new Error(`${name} must be at least 8 characters long`);
  }
  if (nodeEnv === "production" && value.startsWith("demo-")) {
    throw new Error(`${name} is a demo passcode and must not be used in production`);
  }
  return value;
}

// Like getString, but an empty value is allowed (it means "no prefix").
function getOptionalText(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined ? fallback : value;
}

const nodeEnv = getString("NODE_ENV", "development");
const ollamaEmbedModel = getString("OLLAMA_EMBED_MODEL", "nomic-embed-text");
// nomic-embed-text was trained with these prefixes and gives much better search results with them.
// Other models usually need none. Changing a prefix means documents must be ingested again.
const isNomic = ollamaEmbedModel.startsWith("nomic-embed-text");

const apiKeys = {
  hr_key: getApiKey("API_KEY_HR_KEY", nodeEnv),
  finance_key: getApiKey("API_KEY_FINANCE_KEY", nodeEnv),
  general_key: getApiKey("API_KEY_GENERAL_KEY", nodeEnv),
};

// If two teams shared a key we could not tell who is calling.
if (new Set(Object.values(apiKeys)).size !== Object.values(apiKeys).length) {
  throw new Error("Each team must have a different API key");
}

const loginPasscodes = {
  hr_key: getLoginPasscode("LOGIN_PASSCODE_HR_KEY", nodeEnv),
  finance_key: getLoginPasscode("LOGIN_PASSCODE_FINANCE_KEY", nodeEnv),
  general_key: getLoginPasscode("LOGIN_PASSCODE_GENERAL_KEY", nodeEnv),
};

export const env = {
  nodeEnv,
  port: getPort("PORT", 4000),
  corsOrigin: getString("CORS_ORIGIN", "http://localhost:5173"),
  ollamaBaseUrl: getString("OLLAMA_BASE_URL", "http://localhost:11434"),
  ollamaModel: getString("OLLAMA_MODEL", "llama3.2"),
  ollamaEmbedModel,
  embedQueryPrefix: getOptionalText("OLLAMA_EMBED_QUERY_PREFIX", isNomic ? "search_query: " : ""),
  embedDocumentPrefix: getOptionalText("OLLAMA_EMBED_DOCUMENT_PREFIX", isNomic ? "search_document: " : ""),
  chromaUrl: getString("CHROMA_URL", "http://localhost:8000"),
  chromaCollection: getString("CHROMA_COLLECTION", "knowledge_chunks"),
  // Rate limits for POST /ask (see middleware/rateLimit.ts).
  askRateLimitPerMinute: getPositiveInteger("ASK_RATE_LIMIT_PER_MINUTE", 10), // questions per team per minute
  authFailureLimit: getPositiveInteger("AUTH_FAILURE_LIMIT", 20), // wrong-key attempts per IP per 15 minutes
  // Only the MCP server (src/mcp) uses this: the API key of the team it acts for. Empty = not set.
  // It is a secret: never log it. The MCP server checks it against `apiKeys` like any other key.
  mcpApiKey: getString("MCP_API_KEY", ""),
  apiKeys,
  loginPasscodes,
};
