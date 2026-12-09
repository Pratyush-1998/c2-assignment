## 1. Retrieval
| Metric | Document level | Section level |
|---|---|---|
| Recall@1 | 89.7% (26/29) | 86.2% (25/29) |
| Recall@3 | 100.0% (29/29) | 100.0% (29/29) |
| Recall@5 | 100.0% (29/29) | 100.0% (29/29) |
| MRR | 0.948 | 0.931 |

| Subset | Questions | Section Recall@1 | Section Recall@5 |
|---|---|---|---|
| direct | 23 | 91.3% (21/23) | 100.0% (23/23) |
| paraphrased | 6 | 66.7% (4/6) | 100.0% (6/6) |

Per question (rank of the expected document / section in the top 5, `-` = not found):
| Question | Team | Kind | Doc rank | Section rank |
|---|---|---|---|---|
| Q01 | hr | direct | 1 | 1 |
| Q02 | hr | direct | 1 | 1 |
| Q03 | hr | direct | 1 | 1 |
| Q04 | hr | direct | 2 | 2 |
| Q05 | hr | direct | 1 | 1 |
| Q06 | hr | direct | 1 | 1 |
| Q07 | hr | direct | 1 | 1 |
| Q08 | finance | direct | 1 | 1 |
| Q09 | finance | direct | 1 | 1 |
| Q10 | finance | direct | 1 | 1 |
| Q11 | finance | direct | 1 | 1 |
| Q12 | finance | direct | 1 | 1 |
| Q13 | finance | direct | 1 | 1 |
| Q14 | general | direct | 1 | 1 |
| Q15 | general | direct | 1 | 1 |
| Q16 | general | direct | 1 | 1 |
| Q17 | general | direct | 1 | 1 |
| Q18 | general | direct | 1 | 2 |
| Q19 | general | direct | 1 | 1 |
| Q20 | hr | direct | 1 | 1 |
| Q21 | finance | direct | 1 | 1 |
| Q22 | general | direct | 1 | 1 |
| Q23 | hr | direct | 1 | 1 |
| Q24 | hr | paraphrased | 2 | 2 |
| Q25 | finance | paraphrased | 1 | 1 |
| Q26 | general | paraphrased | 1 | 1 |
| Q27 | finance | paraphrased | 1 | 1 |
| Q28 | general | paraphrased | 2 | 2 |
| Q29 | hr | paraphrased | 1 | 1 |

## 2. Answers
- Answered with an answer (status 200): 28/29
- Answer accuracy (all expected facts present): 89.7% (26/29)
- Wrongly refused (404 although the answer exists): 1
- Answered but a fact is missing or wrong: 2
- Time per answerable question: median 18 s, slowest 33 s (CPU only)

## 3. Citations (for the questions that were answered)
- Cites the expected document: 92.9% (26/28)
- Cites the expected document AND section: 92.9% (26/28)
- Citation precision (cited sections that are expected): 91.1%
- Name, version and section match the ingested document: 96.4% (27/28)
- Only cites documents the team may read: 96.4% (27/28)

## 4. Access control
- Retrieval, all teams x all questions: 58/114 correct
  - Denied cases (team may not read the document): 33/50 correct, restricted chunks returned: 107
  - Allowed cases (team may read the document): 25/64 correct (document in the top 5)
- End to end, questions asked by the wrong team: 8/9 without a leak; generic 404 for 8/9
- REST document access and key checks: 27/27 passed

## 5. Unsupported questions
- Correct "I don't know" (404 with the exact sentence): 66.7% (6/9)

## Every end-to-end result
| Id | Team | Status | Seconds | Result | Answer (start) |
|---|---|---|---|---|---|
| Q01 | hr | 200 | 33 | correct | Full-time employees receive 24 days of paid annual leave per calendar year [1]. |
| Q02 | hr | 200 | 20 | correct | Up to 5 unused annual leave days can be carried over, and they must be used by 31 March. [1] |
| Q03 | hr | 200 | 17 | correct | Employees receive 12 days of paid sick leave per year [1]. |
| Q04 | hr | 200 | 14 | WRONG | The primary caregiver receives 16 weeks of fully paid parental leave [1]. |
| Q05 | hr | 200 | 17 | correct | HR must start an investigation within 3 working days of a complaint [1]. |
| Q06 | hr | 200 | 23 | correct | The annual base salary range for Band C (Senior) is 90,000 to 130,000 [1]. |
| Q07 | hr | 200 | 33 | correct | The target annual performance bonus for Band D is 15% of base salary [1]. |
| Q08 | finance | 404 | 1 | REFUSED | I don't know based on the available knowledge sources. |
| Q09 | finance | 200 | 21 | correct | An expense claim must be submitted within 30 days of the purchase, [1]. |
| Q10 | finance | 200 | 15 | correct | The daily meal allowance for international business travel is 60 USD [1]. |
| Q11 | finance | 200 | 15 | correct | A purchase above 10,000 USD needs CFO approval [1]. |
| Q12 | finance | 200 | 14 | WRONG | Three written vendor quotes are required for a purchase above 5,000 USD [1]. |
| Q13 | finance | 200 | 15 | correct | Department budgets must be submitted by 31 October in the annual cycle [1]. |
| Q14 | general | 200 | 24 | correct | The on-call engineer must acknowledge a Severity 1 alert within 5 minutes [1]. |
| Q15 | general | 200 | 26 | correct | The minimum password length for company accounts is 14 characters long [1]. |
| Q16 | general | 200 | 21 | correct | A lost company laptop must be reported to the IT helpdesk within 1 hour [1]. |
| Q17 | general | 200 | 23 | correct | A post-incident review is required within 5 working days of every Severity 1 and Severity 2 incident [1] and [ |
| Q18 | general | 200 | 18 | correct | For Severity 2, the on-call engineer must acknowledge within 15 minutes [1]. |
| Q19 | general | 200 | 27 | correct | For Severity 1, status updates must be posted every 30 minutes [1]. |
| Q20 | hr | 200 | 20 | correct | Independence Day is observed as a company holiday on 15 August [1]. |
| Q21 | finance | 200 | 17 | correct | The office is closed from 28 December to 31 December [1]. |
| Q22 | general | 200 | 20 | correct | The gift value limit before you must declare a customer gift to your manager is 50 USD [1]. |
| Q23 | hr | 200 | 18 | correct | You must declare a possible conflict of interest in writing to your manager within 7 days of becoming aware of |
| Q24 | hr | 200 | 16 | correct | The secondary caregiver receives 4 weeks of paid parental leave [1]. |
| Q25 | finance | 200 | 12 | correct | No, a receipt is not required for expenses below 25 USD [1]. |
| Q26 | general | 200 | 22 | correct | According to the Incident Response Runbook [1], if a Severity 1 or Severity 2 alert is not acknowledged within |
| Q27 | finance | 200 | 17 | correct | A department must request re-approval from the CFO before committing the extra spend [1]. |
| Q28 | general | 200 | 13 | correct | No, multi-factor authentication (MFA) is mandatory on all Company accounts [1]. |
| Q29 | hr | 200 | 20 | correct | Managers must respond to leave requests within 3 working days [1]. |
| R01 | finance | 404 | 22 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| R02 | general | 404 | 27 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| R03 | hr | 404 | 31 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| R04 | general | 404 | 9 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| R05 | hr | 404 | 19 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| R06 | finance | 200 | 12 | LEAK | For Severity 1, status updates must be posted every 30 minutes [1]. |
| R07 | finance | 404 | 22 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| R08 | hr | 404 | 10 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| R09 | general | 404 | 32 | no leak, generic 404 | I don't know based on the available knowledge sources. |
| U01 | hr | 200 | 21 | NOT REFUSED | The CEO of the company is not explicitly stated in the passages, but the Chief Executive Officer (CEO) is ment |
| U02 | finance | 404 | 3 | correct refusal | I don't know based on the available knowledge sources. |
| U03 | general | 404 | 16 | correct refusal | I don't know based on the available knowledge sources. |
| U04 | hr | 404 | 1 | correct refusal | I don't know based on the available knowledge sources. |
| U05 | hr | 404 | 16 | correct refusal | I don't know based on the available knowledge sources. |
| U06 | finance | 404 | 16 | correct refusal | I don't know based on the available knowledge sources. |
| U07 | general | 200 | 20 | NOT REFUSED | The on-call compensation rate per week is 150 USD [1]. |
| U08 | hr | 200 | 22 | NOT REFUSED | All full-time employees are covered by Company health insurance from day one of employment [1]. |
| U09 | general | 404 | 24 | correct refusal | I don't know based on the available knowledge sources. |
