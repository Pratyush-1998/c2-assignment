# Demo recording script (4 to 5 minutes)

**Goal:** show that Secure Knowledge Assistant (1) starts with one command, (2) rejects unknown callers, (3) answers with citations,
(4) keeps each team's documents private, (5) says "I don't know" instead of guessing, and (6) offers the same safe search through MCP.

| Time | Scene | Shows |
|---|---|---|
| 0:00 - 0:25 | 1. Intro and architecture | The problem and the diagram |
| 0:25 - 1:00 | 2. Docker startup | `docker compose up --build`, healthy services, documents loaded |
| 1:00 - 1:35 | 3. API-key authentication ("login") | 401 without a key, 401 with a wrong key |
| 1:35 - 2:25 | 4. Asking a question | Answer from the HR documents |
| 2:25 - 2:50 | 5. Citations | Document, section, version |
| 2:50 - 3:35 | 6. Team-based restrictions | Finance cannot read HR content; the body cannot change the team |
| 3:35 - 3:55 | 7. "I don't know" | An unsupported question |
| 3:55 - 4:40 | 8. MCP tool usage | `list_sources`, `search_knowledge`, `get_document_section` |
| 4:40 - 5:00 | 9. Wrap-up | Tests and measured results |

> Answers take **1 to 3 minutes** on a CPU. Do not wait on camera: record the command being sent, then **cut or speed up** the waiting
> (or record the answers beforehand and show them). In the script below, "[CUT]" marks where to do that.

## Before you record (10 minutes of preparation)

1. **Start Docker beforehand** so the 2.3 GB model download is not on camera: `docker compose up --build -d`, then wait until
   `docker compose logs ingest` ends with `Done.`. Re-record the startup scene (scene 2) with `docker compose down` then `docker compose up -d` (models stay in the volumes, so it takes seconds).
2. **Warm up the model** so the first answer is not extra slow: ask one throwaway question.
3. Open **one PowerShell window** (font size 18 or larger) in the project folder and paste this setup (it only sets variables; the keys are the demo keys from `.env.example`):

```powershell
$hr  = @{ "x-api-key" = "demo-hr-key-7f3a9c1e2b4d" }
$fin = @{ "x-api-key" = "demo-finance-key-5d8e0a6c9b31" }
$u   = "http://localhost:4000/ask"
function Ask($headers, $q, $extra = @{}) {
  $body = (@{ question = $q } + $extra) | ConvertTo-Json
  try { Invoke-RestMethod -Method Post -Uri $u -Headers $headers -ContentType "application/json" -Body $body -TimeoutSec 300 | ConvertTo-Json -Depth 5 }
  catch { "HTTP " + $_.Exception.Response.StatusCode.value__; $_.ErrorDetails.Message }
}
```

4. Browser tabs ready: `docs/architecture.md` rendered (or the README diagram), and `http://localhost:5173` (the frontend).
5. For scene 8 install **Claude Desktop** with the MCP config from [README section 11](../README.md#11-mcp-configuration), set to the **HR** key, and have a second config file ready for the **Finance** key. No Claude Desktop? Use the fallback in scene 8.
6. Close other apps (the model needs the RAM). Hide anything private (browser bookmarks, other terminals).

## Scene 1: Intro and architecture (0:00 - 0:25)

**Show:** the Mermaid diagram from `docs/architecture.md`.

**Say:**
> "Companies keep confidential documents: salaries, budgets, incident runbooks. A normal AI chatbot can leak them or make things up.
> Secure Knowledge Assistant answers only from the documents *your team* may read, and it runs fully on this machine with Ollama and ChromaDB.
> The flow: the API key decides the team, the agent searches ChromaDB with a team filter, and only then does the local model write the answer, with citations.
> The model never sees text the team is not allowed to read."

## Scene 2: Docker startup (0:25 - 1:00)

**Show:** the terminal.

```powershell
docker compose up -d
docker compose ps
docker compose logs ingest
```

**Say:**
> "One command starts everything: `docker compose up --build`. Here are the services: ChromaDB and Ollama have no ports on my machine, only the backend can reach them.
> They all report healthy. The backend waits for them. A one-time job pulled the models, and another loaded the eight sample documents (HR, Finance, Engineering, Public).
> Models and documents live in volumes, so restarts are quick."

**Point at:** `healthy` in `docker compose ps`, the line `Done.` in the ingest log. Optionally open `http://localhost:5173` for 5 seconds and point at the **Backend: Online** status.
**Be honest if asked:** the frontend chat page is still a mock-data prototype; real questions go through the API.

## Scene 3: API-key authentication (1:00 - 1:35)

There is no login page: **the API key is the login.** It identifies the team.

```powershell
Ask @{} "How many unused leave days can I carry over?"
Ask @{ "x-api-key" = "demo-wrong-key-0000000000" } "How many unused leave days can I carry over?"
```

**Expected:** `HTTP 401` and `Invalid or missing API key` both times (the same answer for a missing and a wrong key).

**Say:**
> "Without a key, or with a wrong key, the answer is the same 401. The server never reveals which part was wrong.
> A valid key does two things: it lets me in, and it tells the server which team I belong to. That is the only way the team is decided."

## Scene 4: Asking a question (1:35 - 2:25)

```powershell
Ask $hr "How many unused leave days can I carry over, and by when must I use them?"
```

[CUT the waiting.] **Expected:** `success: true`, an answer such as "up to a maximum of 5 days ... by 31 March [1]", and one citation.

**Say:**
> "I am the HR team. I ask in plain language. The agent retrieves the right section, checks it really answers the question, writes the answer, and a code check
> verifies it is grounded. Five days, used by the thirty-first of March, exactly what the policy says."

## Scene 5: Showing citations (2:25 - 2:50)

**Point at** the `citations` array in the same output.

**Say:**
> "Every answer has citations: document name, section and version, here the Employee Leave Policy, section 2.1, version 3.2.
> The `[1]` in the answer points to the first citation. These come from the stored document data, not from the model's text, so the model cannot invent a source."

## Scene 6: Team-based document restrictions (2:50 - 3:35)

```powershell
# Finance asks the same HR question
Ask $fin "How many unused leave days can I carry over, and by when must I use them?"

# Finance tries to claim to be HR in the request body
Ask $fin "How many unused leave days can I carry over, and by when must I use them?" @{ team = "hr" }
```

[CUT the waiting.] **Expected:** `HTTP 404`, `"answer": "I don't know based on the available knowledge sources."`, `"citations": []` both times.

**Say:**
> "Now I am the Finance team and ask the same HR question. The answer is: I don't know. The HR policy exists, but Finance may not read it,
> so the search never returns it. It is not a model that politely hides something: the text is never retrieved.
> And it looks exactly like a question about a document that does not exist, so nobody can even discover that restricted content exists.
> If I add `team: hr` to the request body, it is ignored: the key decides."

*(Optional, 15 seconds: run `GET /api/documents/hr-002` with the Finance key and with `does-not-exist`; both return the identical 404.)*

## Scene 7: "I don't know" (3:35 - 3:55)

```powershell
Ask $hr "Who is the CEO of the company?"
```

[CUT the waiting.] **Expected:** `HTTP 404` with `I don't know based on the available knowledge sources.`

**Say:**
> "The documents do not say who the CEO is. The assistant does not guess and does not use outside knowledge: it says it doesn't know."

## Scene 8: MCP tool usage (3:55 - 4:40)

**Show:** Claude Desktop (HR key). Type, one at a time:

1. *"List the documents I can access."* -> calls `list_sources` (HR sees its own and the public documents only).
2. *"Search the knowledge base for how many leave days I can carry over."* -> calls `search_knowledge`, returns cited sections.
3. *"Show me Section 3 of hr-leave-policy."* -> calls `get_document_section`.

**Say:**
> "The same documents are available as an MCP server with exactly three read-only tools. The team comes from the API key in the server's configuration,
> not from anything I type: no tool even has a team parameter. Here: list sources, search, and read one section."

**Restriction (15 seconds, optional):** switch to the Finance config, restart Claude Desktop, ask for *"Section 3 of hr-leave-policy"* -> `Section not found`.

**Fallback without Claude Desktop** (works in a terminal, from `backend/`, needs `npm run build` once):

```powershell
$env:MCP_API_KEY = "demo-hr-key-7f3a9c1e2b4d"
npx @modelcontextprotocol/inspector node dist/mcp/server.js
```

(`npx` downloads the MCP Inspector on first use, so run it once before recording. Open the Inspector's page, choose **Tools**, run `list_sources`, `search_knowledge`, `get_document_section`. This fallback was not run while preparing this script; the server itself was verified with an MCP client over stdio.)

## Scene 9: Wrap-up (4:40 - 5:00)

**Show:** `backend/docs/security-test-report.md` and `docs/evaluation-report.md` (the summary table at the top).

**Say:** use the real numbers from the evaluation report's summary table (do not quote numbers from memory; open the report and read them).
> "It is covered by 441 automated tests, including ten security requirements, and I measured it on 47 questions across HR, Finance, Engineering and Public documents:
> [read retrieval Recall@5, answer accuracy, access-control result and refusal rate from the report]. The report also lists the limitations honestly."

## Checklist for the final video

- [ ] Total length 4 to 5 minutes; waiting time cut or sped up (say "sped up" on screen if you speed it up).
- [ ] No real secrets visible. Only the demo keys appear (they are documented as local-only).
- [ ] Every scene from the list is covered: authentication, a question, citations, team restrictions, "I don't know", MCP, Docker startup.
- [ ] You said that the UI chat page is a prototype with mock data (if you show the UI).
- [ ] Terminal font is large enough to read at 720p.
