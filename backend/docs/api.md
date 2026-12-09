# Secure Knowledge Assistant: REST API (`POST /ask`)

Ask a question in plain language and get an answer that is based **only** on documents your team is allowed to read, with citations.

- Base URL (local): `http://localhost:4000`
- Machine-readable spec: [`openapi.yaml`](./openapi.yaml)
- Postman collection: [`postman/secure-knowledge-assistant.postman_collection.json`](./postman/secure-knowledge-assistant.postman_collection.json)

## POST /ask

### Authentication

Send your team's API key in the `x-api-key` header.

- The server finds your team **from the key**. There is no way to say "I am team X" in the body, query string or question: such fields are ignored.
- A missing or wrong key gives the same `401` response in both cases.
- Never put a key in a URL or share it in chat. Keys are not written to logs.

### Request

```
POST /ask
Content-Type: application/json
x-api-key: <your team's key>
```

```json
{ "question": "What is the employee leave policy?" }
```

| Field      | Type   | Rules                                                          |
| ---------- | ------ | -------------------------------------------------------------- |
| `question` | string | Required. 1 to 500 characters (spaces at both ends are removed). |

Other fields are ignored. The body can be at most 4 kb.

### Responses

Every response is JSON with a `success` flag.

**200 - answered** (`citations` is empty for a greeting like "hi")

```json
{
  "success": true,
  "answer": "Full-time employees receive 20 days of paid annual leave [1].",
  "citations": [
    { "documentName": "HR Leave Policy", "section": "Annual Leave", "version": "2.1" }
  ]
}
```

The numbers in the answer text match the list: `[1]` is `citations[0]`, `[2]` is `citations[1]`, and so on. Citations never contain document text.

**404 - nothing relevant and authorized**

```json
{
  "success": false,
  "error": "Not found",
  "answer": "I don't know based on the available knowledge sources.",
  "citations": []
}
```

This one response is used when nothing matched, when the content exists but belongs to another team, and when the question is off topic. It never says which one it was, so it cannot be used to discover restricted documents.

**Errors**

```json
{ "success": false, "error": "<message>" }
```

| Status | When                                                         | `error`                                             |
| ------ | ------------------------------------------------------------ | --------------------------------------------------- |
| 400    | `question` missing, not text, empty or over 500 characters   | `"question" must be a non-empty string of at most 500 characters` |
| 400    | Body is not valid JSON                                       | `Invalid request body`                              |
| 401    | Missing or wrong API key                                     | `Invalid or missing API key`                        |
| 413    | Body larger than 4 kb                                        | `Invalid request body`                              |
| 429    | Rate limit reached (see below)                               | `Too many requests. Please try again later.`        |
| 500    | Unexpected server error (details are only in the server log) | `Internal server error`                             |
| 503    | The language model (Ollama) or vector database is unavailable | for example `Language model is unavailable`         |

### Rate limiting

| Limit                  | Counted per          | Default            | Setting                      |
| ---------------------- | -------------------- | ------------------ | ---------------------------- |
| Questions              | team (from the key)  | 10 per minute      | `ASK_RATE_LIMIT_PER_MINUTE`  |
| Wrong API keys (401s)  | IP address           | 20 per 15 minutes  | `AUTH_FAILURE_LIMIT`         |

When a limit is reached the response is `429` with a `Retry-After` header (seconds to wait). The standard `RateLimit` headers (IETF draft 7) show what is left. Invalid questions count too. Valid requests never use up the wrong-key allowance.

Notes for operators:

- Counters are kept in the server's memory. They reset on restart and are not shared between several servers (use a shared store such as Redis if you run more than one instance).
- Behind a reverse proxy, every client looks like the proxy's address unless Express `trust proxy` is configured. This project does not enable it, because turning it on without a trusted proxy lets callers fake their address.
- One question needs several language-model calls. On a CPU-only machine an answer can take one to three minutes, so use a client timeout of at least 3 minutes.

### Logging and audit log

The server logs one line per request: method, path (without query string), status code and team name. Unexpected errors log only the error's name and message, with no stack trace.

Every API call (and every MCP tool call) also writes one **audit entry** (a JSON line starting with `[audit]`):

```
[audit] {"timestamp":"2026-12-03T05:31:16.309Z","team":"hr","action":"POST /ask","query":"What is the employee leave policy?","outcome":"success","channel":"api","detail":"HTTP 200"}
```

| Field       | Meaning |
| ----------- | ------- |
| `timestamp` | When it happened (ISO 8601, UTC) |
| `team`      | The team proven by the API key, or `anonymous` when the key was missing or wrong |
| `action`    | The endpoint (`POST /ask`, `GET /api/documents/:id`) or the MCP tool name (`search_knowledge`) |
| `query`     | The question, **sanitized**: API keys, key-like tokens, emails and long numbers are replaced with `[REDACTED_...]`, control characters are removed, and it is cut to 100 characters. Left out when there is none, and always left out for `anonymous` callers |
| `outcome`   | `success`, `denied` (missing/wrong key, rate limit), `not_found` (nothing found, **including** restricted content: it looks the same as missing on purpose) or `error` (invalid input, outage, crash) |
| `channel`   | `api` or `mcp` |
| `detail`    | Optional fixed text such as `HTTP 404` |

Never logged: API keys, request headers, answers, citations, document text or chunks. The public `GET /api/health` is not audited. Audit lines go to standard output (standard error in the MCP server); in production send them to a log service that cannot be edited by the application. Silent while running tests. See [`security-test-report.md`](./security-test-report.md).

## Try it

First start the stack (see the main README: Ollama, ChromaDB, `npm run ingest:samples`, `npm run dev`). The demo keys are in `backend/.env`. The examples read them from environment variables instead of typing them.

### curl (macOS / Linux / Git Bash)

```bash
export API_KEY_HR="<the HR key from backend/.env>"

# 1. A question the HR team can answer (200)
curl -sS --max-time 240 -X POST http://localhost:4000/ask \
  -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_HR" \
  -d '{"question": "What is the employee leave policy?"}'

# 2. Nothing relevant for this team (404)
curl -sS --max-time 240 -i -X POST http://localhost:4000/ask \
  -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_HR" \
  -d '{"question": "What is the engineering on-call rotation?"}'

# 3. Missing key (401)
curl -sS -i -X POST http://localhost:4000/ask \
  -H "Content-Type: application/json" \
  -d '{"question": "What is the employee leave policy?"}'

# 4. Invalid body (400)
curl -sS -i -X POST http://localhost:4000/ask \
  -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_HR" \
  -d '{"question": ""}'

# 5. Trying to claim another team: the "team" field is ignored, the key decides
curl -sS --max-time 240 -X POST http://localhost:4000/ask \
  -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_HR" \
  -d '{"question": "What is the engineering on-call rotation?", "team": "engineering"}'
```

### PowerShell (Windows)

PowerShell removes quotes when passing JSON to `curl.exe`, so use `Invoke-RestMethod`:

```powershell
$headers = @{ "x-api-key" = "<the HR key from backend/.env>" }
$body = @{ question = "What is the employee leave policy?" } | ConvertTo-Json

# 200 answer
Invoke-RestMethod -Method Post -Uri http://localhost:4000/ask -Headers $headers `
  -ContentType "application/json" -Body $body -TimeoutSec 240

# Errors (401, 404, ...) throw in PowerShell; read the status and body like this:
try {
  Invoke-RestMethod -Method Post -Uri http://localhost:4000/ask -ContentType "application/json" -Body $body
} catch {
  $_.Exception.Response.StatusCode.value__   # 401
  $_.ErrorDetails.Message                    # {"success":false,"error":"Invalid or missing API key"}
}
```

### Postman

Import `docs/postman/secure-knowledge-assistant.postman_collection.json`, open the collection's **Variables** tab and paste a team key into `apiKey` (current value only, so it is not synced or exported). The collection contains the success, not-found, validation, authentication and team-spoofing requests, each with tests.
