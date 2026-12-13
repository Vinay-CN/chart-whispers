# Evidence — Stage: Design

## Sessions

| Date | Surface (CLI / IDE / Cloud / GitHub review / exec in CI) | Model | Reasoning effort | Why this model + effort | Task / prompt (short) | Result | Commit / PR / issue link |
|---|---|---|---|---|---|---|---|
| 2026-12-13 | Codex desktop (IDE) | GPT-6.2 Astra | High | Architecture and alert boundary decisions affect every consumer of the same levels | Design the system, worker tick, state machine and data model, and challenge section 5 | Rendered all four diagrams and proposed 12 rules for owner approval | [Architecture](../ARCHITECTURE.md) · [Diagrams](../diagrams.md) |
| 2026-12-13 | Codex desktop (IDE) | GPT-6.2 Astra | High | Schema constraints, worker persistence and RLS required checking across revisions and users | Apply the approved section 5 decisions and update PR #20 | Updated the spec and ER diagram, rendered all four diagrams, and exercised the initial migration in PGlite with simulated Supabase roles | [PR #20](https://github.com/Vinay-CN/chart-whispers/pull/20) |
| 2026-12-13 | Codex desktop (IDE) | GPT-6 Luna | Medium | Scaffolded the agreed stack and seed data from the existing project spec | Set up app, test and worker entry points, directories, environment template and migrations | Production build and TypeScript check pass; 20 stock rows span five sectors | [PR #21](https://github.com/Vinay-CN/chart-whispers/pull/21) |

## Screenshots

![Rendered system architecture](screenshots/03-system-architecture.png)

## Notes
