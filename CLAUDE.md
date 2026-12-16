# audio-queue-demo: notes for coding agents

The React (Create React App) demo for audioq. The library lives in `../audioq`; read its
`CLAUDE.md` for the architecture, conventions, iOS facts and device-testing workflow, and
`../audioq/.claude/skills/verify-in-demo/SKILL.md` for demo conventions.

## Commands

```bash
node scripts/use-local-audioq.js   # install the ../audioq checkout (no package.json change)
npm run validate                   # all checks, including a Chromium walkthrough of every tab
npm run phone:local                # device-testing build of the local audioq, served on the LAN
npm run deploy                     # publish the public build (no device-testing tools)
```

- The walkthrough needs Playwright's browser once: `npx playwright install chromium`.
- Device-testing tools (`/diagnostics`, `?trace`, `?record`) exist only with
  `REACT_APP_DEVICE_QA=true`; the "public build" check makes sure they stay out of the deploy.
- New features get a `check(...)` in `scripts/e2e/run.js`. US English (cspell).
