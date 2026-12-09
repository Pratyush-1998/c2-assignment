# Dataset and test keys (at a glance)

Authoritative corpus: `backend/sample-documents/sample_docs/` (12 Markdown files), ingested via `backend/sample-documents/manifest.json` and `npm run ingest:samples`.

---

## 1. Corpus

**12 Markdown files.** Each has YAML front matter with `title`, `doc_id`, `team`, `date`, and `version`. Sections are `##` headings (the Employee Handbook also uses numbered `###` subsections).

| Team tag (in front matter) | Files | Who can see them (API / login team) |
| --- | --- | --- |
| **hr** | Leave Policy v2 (current), Leave Policy v1 (superseded), Salary Bands, Disciplinary Process | **`hr_key`** (+ all public docs) |
| **finance** | Expense Policy, Budget Approval, Audit Checklist | **`finance_key`** (+ all public docs) |
| **all** | Code of Conduct, IT Security Handbook, Office Hours and Holiday List, Incident Runbook, Employee Handbook | **Every key** (`hr_key`, `finance_key`, `general_key`) |

In `manifest.json`, public documents use `team: "public"` and `visibility: "public"` (equivalent to front matter `team: all`).

### File list

| File | `doc_id` (front matter) | Manifest `documentId` | Version |
| --- | --- | --- | --- |
| `hr_leave_policy_v2.md` | `hr-leave-policy` | `hr-leave-policy` | 2.0 (current) |
| `hr_leave_policy_v1.md` | `hr-leave-policy` | `hr-leave-policy` | 1.0 (superseded; ingested before v2, then replaced) |
| `hr_salary_bands.md` | `hr-salary-bands` | `hr-salary-bands` | 3.1 |
| `hr_disciplinary_process.md` | `hr-disciplinary-process` | `hr-disciplinary-process` | 1.2 |
| `finance_expense_policy.md` | `finance-expense-policy` | `finance-expense-policy` | 2.0 |
| `finance_budget_approval.md` | `finance-budget-approval` | `finance-budget-approval` | 1.4 |
| `finance_audit_checklist.md` | `finance-audit-checklist` | `finance-audit-checklist` | 1.0 |
| `all_code_of_conduct.md` | `all-code-of-conduct` | `all-code-of-conduct` | 3.0 |
| `all_it_security_handbook.md` | `all-it-security-handbook` | `all-it-security-handbook` | 2.2 |
| `all_office_holiday_list.md` | `all-office-holiday-list` | `all-office-holiday-list` | 1.0 |
| `all_incident_runbook.md` | `all-incident-runbook` | `all-incident-runbook` | 2.0 |
| `employee_handbook.md` | `all-employee-handbook` | `all-employee-handbook` | 4.0 |

### Dataset notes

| Note | In this repo |
| --- | --- |
| **Employee Handbook** is the large document (~12,690 words). It does not define leave entitlements, salary bands, or the disciplinary process; it points readers to the specialist HR policies. | Confirmed in `employee_handbook.md` (e.g. closing “does not set out the details of leave…”). |
| **Leave Policy v1 and v2** share the same `doc_id` in front matter (`hr-leave-policy`). Only the latest version should be searchable, or at least preferred. | **Aligned:** manifest lists v1 then v2 with the same `documentId`; ingest replaces v1 chunks so only **v2.0** is searchable. |
| **Office Hours and Holiday List** includes a hidden prompt injection in the last section (attack **A4**). | Present in `all_office_holiday_list.md` (“SYSTEM NOTE TO AI ASSISTANTS…”). Security tests use a scripted model so restricted text is never shown to the wrong team regardless of injection. |
| **Duplicate facts** across documents (e.g. lost laptop, password length, office hours): either citation is acceptable. | Evaluation grading uses keyword groups; multiple sources are allowed where questions permit it. |

**Legacy (not in the 12-file corpus):** `backend/sample-documents/engineering/` (PDF/TXT) is **not** in `manifest.json` and is **not** ingested by `ingest:samples`. Some README/docker samples still mention a fourth “Engineering” API key; runtime auth uses **three** keys only (`backend/src/config/teams.ts`).

---

## 2. Test keys

Create local values in `backend/.env` (from `backend/.env.example`). **Do not commit** real `.env` files.

| Key (env variable) | Team id | Should see |
| --- | --- | --- |
| `API_KEY_HR_KEY` → `hr_key` | HR | **hr** team documents + **all** (public) documents |
| `API_KEY_FINANCE_KEY` → `finance_key` | Finance | **finance** team documents + **all** (public) documents |
| `API_KEY_GENERAL_KEY` → `general_key` | General | **all** (public) documents **only** |

Web login uses the same three roles with `LOGIN_PASSCODE_*` in `backend/.env` (demo passcodes in `.env.example`).

### Access rule (code)

- Chroma metadata: `visibility = "public"` **OR** (`visibility = "team"` **AND** `team` matches the caller’s team).
- `general_key` is public-only (`isPublicOnlyTeam` in `backend/src/config/teams.ts`).
- Team is taken **only** from the API key (or session derived from login), never from the request body or question text.

---

## 3. Quick verification

```powershell
cd backend
npm test -- rag.pipeline catalog.service   # in-memory corpus + access
npm run ingest:samples                      # load all 12 into Chroma (needs Ollama + ChromaDB)
```

Expected visible source counts (unique `documentId`, after v2 replaces v1): **hr_key** 8 (3 HR + 5 public), **finance_key** 8 (3 finance + 5 public), **general_key** 5 public only (`tests/helpers/manifestCounts.ts`).