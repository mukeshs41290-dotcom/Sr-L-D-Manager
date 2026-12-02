# Build Rules — Senior L&D Manager Multi-Agent System (Prototype)

These rules apply to every step of the build (Steps 1 through 16).

## Mandatory Build Rules
1. Do only the current step. Keep earlier steps working.
2. These specifications are the source of truth. Do not invent duties, KPIs, targets or policies. List questions instead.
3. Use fictional data only, labelled "Fictional sample data".
4. Calculate every number in server code, never with a language model.
5. Keep Gemini calls and keys server-side. Put the model name in one editable setting.
6. Nothing leaves Draft without the required approval. Never auto-approve.
7. Never make or recommend hiring, pay, promotion or disciplinary outcomes.
8. End each step with: what you built, tests passed or failed, what is simulated, open questions. Then stop.

## Purpose
Perform the work of a Senior Learning and Development Manager: turn business goals into workforce capability and prove the result.
Sample setting: a multi-site retail organisation (Fictional sample data).

## Demo Users (Role Switcher, No Sign-In Yet)
- **L&D Manager**: approves L1
- **Head of L&D**: approves L2
- **Viewer**: reads approved items

## Architecture
- **M0** — Manager agent: receives triggers, dispatches workers, checks results, builds one prioritised pack.
- **W01** — Strategy, stakeholders and change
- **W02** — Needs analysis and competencies
- **W03** — Course design
- **W04** — Delivery and facilitation
- **W05** — LMS and learning technology
- **W06** — Measurement and analytics
- **W07** — Leadership and talent
- **W08** — L&D team leadership
- **W09** — Budget and vendors
- **W10** — Compliance and governance
- **W11** — Quality Reviewer
- **S1** — Data validation (code, not AI)
- **S2** — Calculation engine (code, not AI)
- **S3** — Approval and audit (code, not AI)
- **S4** — Runs and export (code, not AI)

## Principles
1. One primary owner for each duty and KPI.
2. Workers never call each other. All handoffs go through M0.
3. Each worker sees only the data it needs. People appear as IDs.
4. Code calculates; agents explain and draft.
5. Report missing data. Never estimate silently.

## Modes
- **AUTO**: agent completes it.
- **DRAFT**: agent prepares, human approves.
- **ASSIST**: human performs it, agent prepares and records.

## Approval Levels
- **L0** (none): calculations, checks, reminders, internal working notes.
- **L1** (L&D Manager): designs, calendar, delivery, LMS rules, spend within limits.
- **L2** (Head of L&D): annual plan, budget request, new platform, vendor contract, mandatory programme change.
- **L3** (escalate now, agent takes no action): privacy or security breach, unmet legal or safety training, grievance, misconduct, material overspend.

## Not In Scope
- No changes to real LMS or HR systems
- No messages sent to anyone
- No real personal data
- No background scheduler
