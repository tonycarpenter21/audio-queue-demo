# audio-queue-demo: notes for coding agents

The React demo for audioq, built with Vite. The library lives in `../audioq`; read its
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
  `VITE_DEVICE_QA=true`; the "public build" check makes sure they stay out of the deploy.
- New features get a `check(...)` in `scripts/e2e/run.js`. US English (cspell).
- Vite: build settings in `vite.config.mjs` (base `/audio-queue-demo/`, output `build/`, unit tests
  with Vitest). Use `import.meta.env.BASE_URL` (it ends in `/`) for links to files in `public/`,
  and `import.meta.env.VITE_DEVICE_QA === 'true'` written out in full, so the public build drops
  the device-testing code.

## Phone layout

At 800px and narrower, or 500px and shorter for a phone on its side (`useIsPhone`; the
stylesheets use the same pair, `@media (width <= 800px), (height <= 500px)`), the page changes
shape, not only size:

- `Header/PhoneHeader.tsx`: a slim bar that stays in view, with every tab in a strip to swipe
  (`Header/tabs.ts` lists the tabs for both headers).
- `ExampleTab/PhoneLayout.css` (`.phone-layout`): buttons in a compact grid, both channels side by
  side, the description folded to two lines. A channel's buttons drop their "(Channel 0)" ending
  (`shortButtonText`); `aria-label` keeps the full text, which the e2e checks press by.
- `LiveDock/`: the dock at the bottom of the screen replaces the per-channel queue boxes and the
  `beside` panel: what each channel plays, the code the last button ran, and (opened) each queue or
  the tab's panel. Its "Code" switch brings back a code block under every button
  (`.code-on` / `.code-off`).
- Wide screens are unchanged. Checks for the phone layout are the `phone:` ones in
  `scripts/e2e/run.js`; add one when a tab gains something that must show on a phone.
