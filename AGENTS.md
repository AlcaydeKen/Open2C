# Corporate SDLC Workflow Rules

You must follow this strict 5-phase lifecycle for every task. Do not jump ahead to writing code until the current phase is approved.

## Git & Branching Rules
- Never make changes directly on `main`. Always verify we are on a feature/fix branch (`feat/...`, `fix/...`, `chore/...`) before editing files.
- Use Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`).
- Ensure `.gitignore` covers environment secrets (`.env*`), dependencies (`node_modules/`), and build artifacts before staging files.

## Phase 1: Discovery & Architecture
- For unfamiliar code or new systems, run `/skill:understand-anything` or `/skill:archify` first to map existing modules, data flow, and side effects.
- Identify affected files, API contracts, and security/edge-case risks before proposing changes.

## Phase 2: Spec & Task Breakdown (Approval Gate)
- Use `/skill:gsd` to write a concise technical spec: Goal, Acceptance Criteria, Files to Modify, and Step-by-Step Tasks.
- **STOP and ask for my approval** on the spec before creating or editing any source files.

## Phase 3: Implementation
- Apply `/skill:karpathy-skills` (surgical edits only, no over-engineering, match existing project conventions).
- For any frontend or UI work, apply `/skill:ui-ux-pro-max` for layout, accessibility, and responsive checks.
- Work one small task at a time and verify each step.

## Phase 4: QA, Security & Code Review
- Before marking any feature complete, run `/skill:gstack` to perform a code review, security check (input validation, auth, secrets), and test verification.
- Write or update unit/integration tests covering happy paths and edge cases.

## Phase 5: Documentation & PR Handoff
- Summarize changes clearly for a Pull Request: What changed, Why, How to test, and any database/env updates.
- Update architecture diagrams (`/skill:archify`) or README docs if system structure changed.
