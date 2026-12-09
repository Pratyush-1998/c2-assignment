// One-off script that created sample-documents/engineering/production-runbook.pdf
// Run again only if you change the text:  npx tsx tests/helpers/generateSamplePdf.ts

import { writeFileSync } from "node:fs";
import { makePdf } from "./makePdf.js";

const lines = [
  "Production Incident Runbook",
  "Classification: ENGINEERING-CONFIDENTIAL (demo data)",
  "",
  "1. Severity Levels",
  "Severity 1 means the production API is down or customer data is at risk. Severity 2 means a major feature is degraded",
  "but a workaround exists. Severity 3 covers minor issues that can wait until the next working day. The on-call engineer",
  "decides the severity within 10 minutes of the first page and records it in the incident channel.",
  "",
  "2. Incident Response Steps",
  "Acknowledge the page within 15 minutes. Open a dedicated incident channel and post the severity and a one-line summary.",
  "Assign an incident commander for every Severity 1 incident, who coordinates the work and handles communication so that",
  "engineers can focus on the fix. Post a status update every 30 minutes until the incident is resolved. Check the latest",
  "deployment first, because most incidents are caused by a recent change. If a recent deployment is the likely cause,",
  "start the rollback procedure before searching for the root cause. Never make untracked manual changes in production.",
  "",
  "3. Rollback Procedure",
  "To roll back the API, run the deploy script with the previous release tag. The script restarts the API servers one at a",
  "time, so customers see no downtime. Verify the health endpoint returns status ok on every server before closing the",
  "rollback. Database migrations are not rolled back automatically and need approval from the database owner.",
  "",
  "4. Database Recovery",
  "Nightly backups are kept for 35 days and are stored in a separate region. Point-in-time recovery is available for the",
  "last 7 days. Restoring a backup requires approval from the engineering director and a written incident reference.",
  "",
  "5. After the Incident",
  "Hold a blameless post-incident review within five working days. Publish the timeline, the root cause and the follow-up",
  "actions with owners and due dates.",
];

writeFileSync("sample-documents/engineering/production-runbook.pdf", makePdf(lines));
console.log("PDF written");
