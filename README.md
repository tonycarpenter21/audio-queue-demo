# Audio Queue Demo

This project is a demo for the NPM package AudioQ.

Package and details can be found at [NPM](https://www.npmjs.com/package/audioq).

The AudioQ package repo can be found at [GitHub NPM Package Repo](https://github.com/tonycarpenter21/audioq).

The demo repo can be found at [GitHub Demo Repo](https://github.com/tonycarpenter21/audio-queue-demo).

This visual demo can be found [here](https://tonycarpenter21.github.io/audio-queue-demo/).

The docs can be found [here](https://tonycarpenter21.github.io/audio-queue-docs/).

This demo app repo requires Node 20.19+ or 22.12+ (it is built with Vite).

## Available Scripts

In the project directory, you can run:

### `npm start`

Starts the Vite dev server at http://localhost:3000/audio-queue-demo/.

### `npm run lint`

### `npm run lint:styles`

### `npm run format`

### `npm run validate`

Runs every check (versions, strictness, formatting, spelling, lint, types, unit tests, unused code,
both builds) and a Chromium walkthrough of every tab. The walkthrough uses Playwright: after
`npm install`, download its browser once with `npx playwright install chromium`.

### `npm run phone` and `npm run phone:local`

Build the demo with its device-testing tools (`/diagnostics`, `?trace`, `?record`) and serve it on
your network for testing on a phone. `phone:local` first installs the `../audioq` checkout instead
of the published package.

### `npm run deploy`

To deploy this to GitHub pages, make sure you have the latest packages installed and run: `npm run deploy`
