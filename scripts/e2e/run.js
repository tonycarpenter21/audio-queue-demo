/**
 * End-to-end check of the built demo in Chromium: every tab is exercised, and the page must not
 * throw or make a request that fails. Needs Playwright with Chromium (npx playwright install
 * chromium) and both builds, which this makes first:
 *   npm run e2e
 * It walks the device-testing build (build/, served with HTTP Range support, which seeking
 * needs), then opens the public build (build-public/) on a server that answers like GitHub Pages.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer } = require('./server');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright is not installed: npm install --no-save playwright && npx playwright install chromium');
  process.exit(2);
}

const PORT = 8765;
const HOST = '127.0.0.1';
const BASE = `http://${HOST}:${PORT}/audio-queue-demo`;
const SITE = `http://${HOST}:${PORT + 1}/audio-queue-demo`;
const demo = path.join(__dirname, '..', '..');
const checks = [];
const check = async (name, run) => {
  try {
    await run();
    checks.push(`✔ ${name}`);
  } catch (error) {
    checks.push(`✖ ${name}: ${error.message}`);
  }
};

/**
 * Notes, in `problems`, every request of a page that fails or is answered with an error. A sound
 * whose download the page itself canceled (a stop, a tab change) is not one.
 */
const watchRequests = (target, label, problems) => {
  target.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText;
    if (request.resourceType() === 'media' && reason === 'net::ERR_ABORTED') return;
    problems.push(`${label}: ${request.method()} ${request.url()} failed (${reason})`);
  });
  target.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${label}: HTTP ${response.status()} for ${response.url()}`);
  });
};

/** Reads the report a page says it saved ("Saved on your computer: qa-reports/…") and removes the file. */
const readSavedReport = (message) => {
  const file = path.join(demo, message.replace(/^.*: /, '').trim());
  const report = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.unlinkSync(file);
  return report;
};

(async () => {
  for (const build of ['build', 'build-public']) {
    if (fs.existsSync(path.join(demo, build, 'index.html'))) continue;
    console.error(`No ${build}/ to test: npm run e2e makes both builds first.`);
    process.exit(2);
  }
  const server = startServer(path.join(demo, 'build'), PORT, { host: HOST });
  const siteServer = startServer(path.join(demo, 'build-public'), PORT + 1, { host: HOST, missing: '404-page' });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { height: 900, width: 1280 } });
  const errors = [];
  const failedRequests = [];
  const logs = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => logs.push(message.text()));
  watchRequests(page, 'page', failedRequests);
  const click = (name) => page.getByRole('button', { exact: false, name }).first().click();
  const openTab = async (label) => {
    await click('More Examples');
    await page.locator('.dropdown-menu button', { hasText: label }).first().click();
    await page.waitForTimeout(300);
  };
  const openTopTab = async (label) => {
    await page.locator('.feature-highlights > button', { hasText: label }).first().click();
    await page.waitForTimeout(300);
  };
  const text = async (selector, index = 0) => (await page.locator(selector).nth(index).innerText()).replace(/\s+/g, ' ');

  await page.goto(`${BASE}/`);

  await check('footer shows the installed audioq version', async () => {
    assert.match(await text('.footer-version'), /Package Version: 3\./);
  });

  await check('queue management: a queued sound appears in the visualizer', async () => {
    await click('Add Sound To End Of Queue (Channel 0)');
    await page.waitForTimeout(800);
    assert.match(await text('.channel-visualizer'), /\.mp3/);
  });

  await check('header tiles do not move on hover or when selected', async () => {
    const tile = page.locator('.feature-highlights > button.active').first();
    await tile.hover();
    assert.equal(await tile.evaluate((element) => getComputedStyle(element).transform), 'none');
  });

  await check('playlist: plays, skips and records history; the panel sits beside the controls', async () => {
    await openTab('Playlist');
    await click('Queue A Playlist (Channel 0)');
    await page.waitForTimeout(1500);
    assert.match(await text('.v3-panel'), /Background Music 0:0\d \/ 2:47 · 1x · playing · 3 up next/);
    const upNext = async () => page.locator('.v3-up-next li').allInnerTexts();
    assert.deepEqual((await upNext()).sort(), ['Laser Volley', 'Teleporter Hum', 'Teleporter Wind-Down']);
    await click('Shuffle Upcoming Tracks (Channel 0)');
    await page.waitForTimeout(200);
    assert.deepEqual((await upNext()).sort(), ['Laser Volley', 'Teleporter Hum', 'Teleporter Wind-Down'], 'shuffle lost tracks');
    await click('Repeat: off (Channel 0)');
    assert.equal(await page.getByRole('button', { name: /Repeat:/ }).innerText(), 'Repeat: all (Channel 0)');
    await click('Next Track (Channel 0)');
    await page.waitForTimeout(1200);
    assert.match(await text('.v3-panel'), /Recently played: getHistory\(0\) Background Music \(stopped/);
    assert.equal(await page.locator('.channel-section').count(), 1, 'only channel 0 has examples here');
    const panel = await page.locator('.example-side-panel').boundingBox();
    const controls = await page.locator('.channel-section').first().boundingBox();
    assert.ok(panel && controls && panel.x > controls.x + controls.width - 1, 'the panel is not to the right of the controls');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(200);
    const scrolled = await page.locator('.example-side-panel').boundingBox();
    assert.ok(scrolled && scrolled.y >= 0 && scrolled.y < 900, 'the panel scrolled out of view (sticky broken)');
    await page.evaluate(() => window.scrollTo(0, 0));
    await click('Stop All Sounds');
    await page.waitForTimeout(300);
    assert.match(await text('.v3-panel'), /Nothing playing/);
  });

  await check('playback: seeks and changes speed', async () => {
    await openTab('Playback & Lock Screen');
    await click('Queue A Playlist (Channel 0)');
    await page.waitForTimeout(1500);
    assert.match(await text('.v3-panel'), /Background Music 0:0\d \/ 2:47 · 1x/);
    await click('Forward 10 Seconds (Channel 0)');
    await click('Speed 1x (Channel 0)');
    await page.waitForTimeout(1000);
    assert.match(await text('.v3-panel'), /Background Music 0:1\d \/ 2:47 · 1\.5x/);
  });

  await check('visualizer: channel 0, channel 1 and the combined spectrum all show signal', async () => {
    await openTab('Visualizer');
    await click('Play Music (Channel 0)');
    await click('Play Laser Fire (Channel 1)');
    await page.waitForTimeout(1500);
    const peaks = await page
      .locator('.v3-spectrum')
      .evaluateAll((spectrums) =>
        spectrums.map((spectrum) => Math.max(...Array.from(spectrum.children, (bar) => parseFloat(bar.style.height))))
      );
    assert.equal(peaks.length, 3);
    peaks.forEach((peak, index) => assert.ok(peak > 4, `spectrum ${index} shows no signal (${peaks.join(', ')})`));
  });

  await check('sprites: preloads, and captions follow the segments that play', async () => {
    await openTab('Sprites & Captions');
    await click('Preload The Sprite');
    await page.waitForTimeout(800);
    assert.ok(
      logs.some((line) => /Sprite preloaded: \d+ KB/.test(line)),
      'no "Sprite preloaded" log'
    );
    await click('Queue Three Lines (Channel 0)');
    const captions = new Set();
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(150);
      captions.add(await text('.v3-caption'));
    }
    for (const line of ['One minute left', 'Red team captured the base', 'Blue team wins!']) {
      assert.ok(
        [...captions].some((caption) => caption.includes(line)),
        `caption "${line}" not shown`
      );
    }
  });

  await check('audio ducking: on when the tab opens', async () => {
    await openTab('Audio Ducking');
    assert.equal(await page.getByRole('button', { name: /Volume Ducking/ }).count(), 1);
    assert.match(await page.getByRole('button', { name: /Volume Ducking/ }).innerText(), /Disable Volume Ducking/);
  });

  await check('advanced queue manipulation: queue details open the debug console', async () => {
    await openTab('Advanced Queue Manipulation');
    await click('Log Queue Details');
    await page.waitForTimeout(300);
    assert.match(await text('.debug-console-body'), /Queue lengths/);
    await page.getByRole('button', { name: '✕' }).click();
  });

  await check('audio info: the channel store shows the playing sound', async () => {
    await openTab('Audio Info');
    await click('Add Sound To Queue (Channel 1)');
    await page.waitForTimeout(1500);
    assert.match(await text('.channel-audio-info', 1), /Status: ▶️ Playing File: \S+\.mp3 .*Items: 1/);
  });

  await check('debug console: the audioq event log shows queue events', async () => {
    await openTab('Notifications & Voice');
    await click('Show Debug Console');
    await click('audioq events: Off');
    await click('Generated Beep');
    await page.waitForTimeout(800);
    assert.ok(
      logs.some((line) => /^audioq \[channel 0\] start/.test(line)),
      'no "audioq [channel 0] start" debug line'
    );
    assert.match(await text('.debug-console-body'), /audioq \[channel 0\] start/);
    await click('audioq events: On');
    await page.getByRole('button', { name: '✕' }).click();
  });

  await check('notifications: dedupe, blob beep and queue limit', async () => {
    for (let i = 0; i < 3; i++) await click('Tap Fast');
    await click('Generated Beep');
    for (let i = 0; i < 4; i++) await click('Queue Up To 2');
    await page.waitForTimeout(1500);
    assert.equal(logs.filter((line) => /Laser #\d+ finished: skipped/.test(line)).length, 2);
    assert.equal(logs.filter((line) => /Rejected: Queue size limit/.test(line)).length, 2);
  });

  await check('volume: mute buttons toggle', async () => {
    await page.goto(`${BASE}/volume-and-looping`);
    await click('Start Looping Audio (Channel 1)');
    await click('Mute Everything');
    assert.equal(await page.getByRole('button', { name: /Everything/ }).innerText(), '🔈 Unmute Everything');
  });

  await check('volume: stereo panning buttons update the code example', async () => {
    await click('Channel 1 Left');
    assert.match(await text('.volume-controls-section'), /setChannelPan\(1, -1\);/);
    await click('Channel 1 Center');
    assert.match(await text('.volume-controls-section'), /setChannelPan\(1, 0\);/);
  });

  await check('changing tabs stops audio (header buttons and the browser back button)', async () => {
    const playbackState = () => page.evaluate(() => navigator.mediaSession.playbackState);
    await openTab('Playlist');
    await click('Queue A Playlist (Channel 0)');
    await page.waitForTimeout(1000);
    assert.equal(await playbackState(), 'playing');
    await openTopTab('Queue Management');
    await page.waitForTimeout(500);
    assert.notEqual(await playbackState(), 'playing', 'still playing after a header tab change');

    await openTab('Playback & Lock Screen');
    await click('Queue A Playlist (Channel 0)');
    await page.waitForTimeout(1000);
    assert.equal(await playbackState(), 'playing');
    await page.goBack();
    await page.waitForTimeout(500);
    assert.notEqual(await playbackState(), 'playing', 'still playing after the back button');
  });

  await check('pause & resume: channel 0 Web Audio mode can be forced, and resets when leaving the tab', async () => {
    await page.goto(`${BASE}/`);
    await openTopTab('Pause & Resume');
    await page.locator('.fade-option-button', { hasText: 'Force' }).click();
    assert.match(await text('.fade-controls-code'), /setChannelWebAudio\(0, 'force'\)/);
    await openTopTab('Queue Management');
    await openTopTab('Pause & Resume');
    assert.match(await text('.fade-controls-code'), /setChannelWebAudio\(0, 'auto'\)/);
  });

  await check('pause & resume: the buttons stop a channel where it is and continue it from there', async () => {
    // How far the visual queue's bar of channel 1 has moved (a percentage of the 2:47 music track)
    const position = async () =>
      parseFloat(
        await page
          .locator('.channel-visualizer')
          .nth(1)
          .locator('.audio-file-progress')
          .evaluate((bar) => bar.style.width)
      );
    const enabled = (name) => page.getByRole('button', { exact: true, name }).isEnabled();
    const standsStill = async (after) => {
      await page.waitForTimeout(500);
      const before = await position();
      await page.waitForTimeout(700);
      assert.equal(await position(), before, `channel 1 kept playing after ${after}`);
      return before;
    };
    const moves = async (after, from) => {
      await page.waitForTimeout(1200);
      const now = await position();
      assert.ok(now > from && now < from + 2, `channel 1 is at ${now}% after ${after}, it was paused at ${from}%`);
    };
    await click('Add Sound To Queue (Channel 1)');
    await moves('queueing', 0);
    assert.deepEqual([await enabled('Pause Channel 1'), await enabled('Resume Channel 1')], [true, false]);

    await click('Pause Channel 1');
    const pausedAt = await standsStill('Pause Channel 1');
    assert.deepEqual([await enabled('Pause Channel 1'), await enabled('Resume Channel 1')], [false, true]);
    await click('Resume Channel 1');
    await moves('Resume Channel 1', pausedAt);

    await click('Toggle Pause Channel 1');
    const toggledAt = await standsStill('Toggle Pause Channel 1');
    await click('Toggle Pause Channel 1');
    await moves('Toggle Pause Channel 1', toggledAt);

    await click('Pause All Channels');
    const allPausedAt = await standsStill('Pause All Channels');
    assert.equal(await enabled('Resume All Channels'), true);
    await click('Resume All Channels');
    await moves('Resume All Channels', allPausedAt);
  });

  await check('priority sounds: a priority sound goes next in line, and an interrupting one plays at once', async () => {
    await openTab('Add Priority Sound');
    assert.equal(await page.title(), 'Priority Sounds - AudioQ Demo');
    // The buttons pick a sound at random: choose for them, so the sounds differ. Channel 1 has the
    // five sound effects, each long enough to still be playing when the next button is pressed.
    const nextSound = (index) => page.evaluate((value) => (Math.random = () => value), (index + 0.5) / 5);
    const visualQueue = page.locator('.channel-visualizer').nth(1);
    const queue = () => visualQueue.locator('.audio-file-text').allInnerTexts();
    await nextSound(2);
    await click('Add Sound To End Of Queue (Channel 1)');
    await nextSound(0);
    await click('Add Sound To End Of Queue (Channel 1)');
    await nextSound(4);
    await click('Add Priority Sound (Channel 1)');
    await page.waitForTimeout(300);
    assert.deepEqual(await queue(), ['long_teleportation.mp3', 'long_teleportation_3.mp3', 'laser_gun_firing.mp3']);
    await nextSound(1);
    await click('Interrupt And Add Priority Sound (Channel 1)');
    await page.waitForTimeout(600);
    assert.deepEqual(await queue(), ['laser_gun_firing_r....mp3', 'long_teleportation_3.mp3', 'laser_gun_firing.mp3']);
    const playing = visualQueue.locator('.audio-file').first().locator('.audio-file-progress');
    assert.ok(parseFloat(await playing.evaluate((bar) => bar.style.width)) > 0, 'the interrupting sound is not playing');
  });

  await check('an address that is not a page shows the first tab', async () => {
    for (const address of ['no-such-page', 'other-features', 'playlist/extra']) {
      await page.goto(`${BASE}/${address}`);
      await page.waitForURL(`${BASE}/queue-management`, { timeout: 5000 });
      await page.waitForFunction(() => document.title === 'Queue Management - AudioQ Demo', null, { timeout: 5000 });
      assert.ok((await page.locator('.channel-section').count()) > 0, `${address} shows no examples`);
    }
  });

  await check('diagnostics: an experiment runs and its report is saved', async () => {
    await page.goto(`${BASE}/diagnostics`);
    const item = page.locator('.diagnostics-item', { hasText: 'audioq queue (current library)' });
    await item.getByRole('button', { name: 'Run' }).click();
    await item.locator('.diagnostics-result').waitFor({ timeout: 40000 });
    assert.match(await item.locator('.diagnostics-result').innerText(), /4 of 4 clips played/);
    await page.locator('.diagnostics-saved').waitFor({ timeout: 5000 });
    const report = readSavedReport(await page.locator('.diagnostics-saved').innerText());
    assert.equal(report.results[0].id, 'audioq-queue');
    assert.ok(
      report.results[0].log.some((line) => line.includes('audioq [channel 0] start')),
      'no debug log in the report'
    );
  });

  await check('diagnostics: pause tests resume where they paused, and record what was heard', async () => {
    for (const title of [
      'Pause: Full volume: play() only',
      'Pause: Full volume: fresh element',
      'Pause: Web Audio: fresh element',
      'Pause: audioq, full volume',
      'Pause: audioq, half volume'
    ]) {
      const item = page.locator('.diagnostics-item', { hasText: title });
      await item.getByRole('button', { name: 'Run' }).click();
      await item.locator('.diagnostics-result').waitFor({ timeout: 15000 });
      const summary = await item.locator('.diagnostics-result').innerText();
      const atPause = Number(/paused at (\d+) ms/.exec(summary)?.[1]);
      const later = Number(/(\d+) ms 300 ms later/.exec(summary)?.[1]);
      assert.ok(atPause >= 700, `${title}: paused at ${atPause} ms`);
      // A fresh element reads 0 until it has loaded, so judge by where it is 300 ms after resuming.
      assert.ok(later >= atPause && later <= atPause + 450, `${title}: ${later} ms 300 ms after resuming from ${atPause} ms`);
    }
    await page
      .locator('.diagnostics-item', { hasText: 'Pause: Full volume: play() only' })
      .getByRole('button', { name: 'Every word once' })
      .click();
    await page.waitForTimeout(500);
    const report = readSavedReport(await page.locator('.diagnostics-saved').last().innerText());
    assert.equal(report.results.find((result) => result.id === 'pause-plain').heard, 'Every word once');
  });

  await check('session recording: ?record logs audioq events and page events, and sends them with a note', async () => {
    await page.goto(`${BASE}/playback-and-lock-screen?record`);
    await click('Queue A Playlist (Channel 0)');
    await page.waitForTimeout(2500);
    await click('Toggle Pause (Channel 0)');
    await page.waitForTimeout(1200);
    await page.locator('textarea').last().fill('e2e: played, paused');
    await click('Send recording');
    const saved = page.locator('div', { hasText: /^Saved on your computer: / });
    await saved.last().waitFor({ timeout: 10000 });
    const report = readSavedReport(await saved.last().innerText());
    assert.equal(report.kind, 'session-recording');
    assert.equal(report.note, 'e2e: played, paused');
    const texts = report.events.map((event) => event.text);
    assert.ok(texts.includes('audioq [channel 0] start'), 'no start event');
    assert.ok(texts.includes('audioq [channel 0] pause'), 'no pause event');
    assert.ok(
      texts.some((text) => /paused; lock screen/.test(text)),
      'no position line'
    );
  });

  await check('session recording: after a send the panel shows a new recording running, next to what was saved', async () => {
    const status = page.locator('.recording-status');
    await page.waitForTimeout(1500);
    assert.match(await status.innerText(), /^● New recording: \d+ events?\./);
    assert.equal(await page.locator('.recording-result').isVisible(), true, 'the saved file is no longer named');
    const count = async () => Number(/(\d+) events?/.exec(await status.innerText())[1]);
    const before = await count();
    await click('Toggle Pause (Channel 0)');
    await page.waitForTimeout(1500);
    assert.ok((await count()) > before, 'the count of the new recording does not grow');
    assert.equal(await page.getByRole('button', { name: 'Download recording' }).isVisible(), false, 'Download is for a send that failed');
  });

  await check('session recording: the page keeps room for the panel, and the debug console opens above it', async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const panel = await page.locator('.recording-panel').boundingBox();
    const show = await page.getByRole('button', { name: 'Show Debug Console' }).boundingBox();
    assert.ok(show.y + show.height <= panel.y, `Show Debug Console ends at ${show.y + show.height}, the panel starts at ${panel.y}`);
    await click('Show Debug Console');
    const console_ = await page.locator('.debug-console').boundingBox();
    assert.ok(
      console_.y + console_.height <= panel.y,
      `the console ends at ${console_.y + console_.height}, the panel starts at ${panel.y}`
    );
    await page.getByRole('button', { name: '✕' }).click();
    await click('Stop All Sounds');
  });

  await check('diagnostics: the first-fade runs finish and ask what was heard', async () => {
    await page.goto(`${BASE}/diagnostics`);
    for (const title of ['First fade: context created at the fade', 'First fade: context started in the tap', 'First fade: audioq']) {
      const item = page.locator('.diagnostics-item', { hasText: title });
      await item.getByRole('button', { name: 'Run' }).click();
      await item.locator('.diagnostics-result').waitFor({ timeout: 15000 });
      assert.match(await item.locator('.diagnostics-result').innerText(), /stood still for up to \d+ ms/);
      await item.getByRole('button', { name: 'Smooth fade' }).waitFor();
    }
  });

  await check('progress trace: ?trace records the bars for 4 seconds and saves them', async () => {
    await page.goto(`${BASE}/?trace`);
    await click('Add Sound To End Of Queue (Channel 0)');
    const note = page.locator('div', { hasText: /^Saved on your computer: / });
    await note.last().waitFor({ timeout: 10000 });
    const report = readSavedReport(await note.last().innerText());
    assert.equal(report.kind, 'progress-trace');
    assert.ok(report.frames.length >= 10, `${report.frames.length} frames`);
    assert.ok(
      report.frames.some((frame) => (frame.widths.visualQueue ?? 0) > 10),
      'visual queue bar never moved'
    );
  });

  // The phone layout, in a page of its own: a slim header with every tab in a strip, both channels
  // side by side, and the dock at the bottom of the screen with the queues and the live panel.
  const phone = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { height: 844, width: 390 } });
  phone.on('pageerror', (error) => errors.push(`phone: ${error.message}`));
  watchRequests(phone, 'phone', failedRequests);
  const tap = async (name) => {
    const button = phone.getByRole('button', { exact: false, name }).first();
    // Under the dock a button cannot be pressed: bring it to the middle of the screen first
    await button.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await button.click();
  };
  const phoneTab = async (label) => {
    await phone.locator('.phone-tab', { hasText: label }).click();
    await phone.waitForTimeout(300);
  };
  const phoneText = async (selector) => (await phone.locator(selector).first().innerText()).replace(/\s+/g, ' ');
  await phone.goto(`${BASE}/`);

  await check('phone: every tab is in the strip, and no tab is wider than the screen', async () => {
    assert.equal(await phone.locator('.header-container').count(), 0, 'the wide header is not shown');
    const tabs = phone.locator('.phone-tab');
    assert.equal(await tabs.count(), 12);
    for (let index = 0; index < 12; index++) {
      const label = await tabs.nth(index).getAttribute('aria-label');
      await tabs.nth(index).click();
      await phone.waitForTimeout(300);
      assert.equal(await phone.locator('.phone-tab.active').getAttribute('aria-label'), label);
      assert.equal(await phone.title(), `${label === 'Add Priority Sound' ? 'Priority Sounds' : label} - AudioQ Demo`);
      const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.equal(overflow, 0, `${label} scrolls sideways`);
      const header = await phone.locator('.phone-header').boundingBox();
      assert.ok(header.y === 0 && header.height < 110, `${label}: the header is a slim bar at the top`);
    }
  });

  await check('phone: channels sit side by side, and the dock shows what plays and the code that ran', async () => {
    await phoneTab('Queue');
    const [channel0, channel1] = await Promise.all([0, 1].map((index) => phone.locator('.channel-section').nth(index).boundingBox()));
    assert.equal(channel0.y, channel1.y, 'the channels share a row');
    assert.ok(channel1.x > channel0.x + channel0.width - 1, 'channel 1 is to the right of channel 0');
    const add = phone.getByRole('button', { name: 'Add Sound To End Of Queue (Channel 1)' });
    assert.equal(await add.innerText(), 'Add Sound To End Of Queue', 'the column names the channel, not the button');
    assert.match(await phoneText('.live-dock-call'), /Tap a button/);
    await tap('Add Sound To End Of Queue (Channel 1)');
    await phone.waitForTimeout(600);
    assert.match(await phoneText('.dock-strip[data-channel="1"]'), /CH 1 \S+\.mp3 playing · 0:0\d \/ 0:\d\d/);
    assert.match(await phoneText('.dock-strip[data-channel="0"]'), /Nothing queued idle/);
    assert.match(await phoneText('.live-dock-call'), /queueAudio\(audioFile, 1\)/);
    const dock = await phone.locator('.live-dock').boundingBox();
    assert.ok(Math.abs(dock.y + dock.height - 844) <= 1, 'the dock sits at the bottom of the screen');
    assert.ok(dock.height < 844 * 0.35, 'the closed dock leaves most of the screen to the buttons');
  });

  await check('phone: the Code switch puts a code block under every button', async () => {
    const codeBlocks = phone.locator('.channel-control-item pre');
    assert.equal(await codeBlocks.first().isVisible(), false);
    await tap('Code: off');
    assert.equal(await codeBlocks.first().isVisible(), true);
    assert.equal(await phone.locator('.live-dock-call').count(), 0, 'the dock no longer repeats the code');
    const [channel0, channel1] = await Promise.all([0, 1].map((index) => phone.locator('.channel-section').nth(index).boundingBox()));
    assert.ok(channel1.y > channel0.y, 'with code blocks the channels stack');
    await tap('Code: on');
    assert.equal(await codeBlocks.first().isVisible(), false);
  });

  await check('phone: the dock lists a queue, and reorders it on the queue manipulation tab', async () => {
    await phoneTab('Reorder');
    for (let i = 0; i < 3; i++) await tap('Add Sound To Queue (Channel 0)');
    await tap('Toggle Pause (Channel 0)');
    await phone.waitForTimeout(300);
    const waiting = async () => phone.locator('.dock-strip[data-channel="0"] .dock-queue-title').allInnerTexts();
    const before = await waiting();
    assert.equal(before.length, 2, 'two sounds wait behind the one that plays');
    await phone
      .locator('.dock-strip[data-channel="0"] .dock-queue-item')
      .first()
      .getByRole('button', { name: /^Move .* down/ })
      .click();
    await phone.waitForTimeout(300);
    assert.deepEqual(await waiting(), [before[1], before[0]]);
    await phone.locator('.dock-strip[data-channel="0"] .dock-queue-remove').first().click();
    await phone.waitForTimeout(300);
    assert.deepEqual(await waiting(), [before[0]]);
    assert.match(await phoneText('.dock-strip[data-channel="0"]'), /paused/);
  });

  await check('phone: a tab with a live panel shows it in the dock', async () => {
    await phoneTab('Captions');
    assert.equal(await phone.locator('.example-side-panel').count(), 0, 'no side panel on phones');
    assert.match(await phoneText('.live-dock .v3-panel'), /Captions from onAudioCue/);
    await phoneTab('Playlist');
    assert.equal(await phone.locator('.live-dock .v3-panel').isVisible(), false, 'the playlist panel opens on request');
    await tap('Queue A Playlist (Channel 0)');
    await phone.waitForTimeout(800);
    assert.match(await phoneText('.dock-strip[data-channel="0"]'), /CH 0 Background Music \+3 playing/);
    await tap('Show panel');
    assert.match(await phoneText('.live-dock .v3-panel'), /Up next \(shuffle changes this order\)/);
    await phoneTab('Queue');
    assert.match(await phoneText('.dock-strip[data-channel="0"]'), /Nothing queued/, 'changing tabs stops the audio');
  });

  await check('phone: while recording, the dock sits above the recording panel', async () => {
    await phone.goto(`${BASE}/queue-management?record`);
    await phone.getByRole('button', { name: 'Send recording' }).waitFor({ timeout: 5000 });
    await phone.waitForTimeout(300);
    const dock = await phone.locator('.live-dock').boundingBox();
    const panel = await phone.getByRole('button', { name: 'Send recording' }).locator('..').boundingBox();
    assert.ok(dock.y + dock.height <= panel.y, `the dock ends at ${dock.y + dock.height}, the panel starts at ${panel.y}`);
    assert.ok(dock.y > 844 / 2, 'the dock is still in the lower half of the screen');
  });

  await check('phone: while recording, Show Debug Console can be pressed and the console opens above the panel', async () => {
    await phone.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await phone.waitForTimeout(200);
    const show = phone.getByRole('button', { name: 'Show Debug Console' });
    // A press lands on whatever is on top: a button under the dock or the panel would not open the console
    await show.click({ timeout: 3000 });
    const [console_, panel] = await Promise.all(
      ['.debug-console', '.recording-panel'].map((selector) => phone.locator(selector).boundingBox())
    );
    assert.ok(
      console_.y + console_.height <= panel.y,
      `the console ends at ${console_.y + console_.height}, the panel starts at ${panel.y}`
    );
    assert.ok(console_.y >= 0, 'the console starts above the top of the screen');
  });

  await phone.close();

  // Each of the next checks starts a session recording, which lasts as long as its page: a page each.
  const recordingPage = async (label) => {
    const fresh = await browser.newPage({ viewport: { height: 900, width: 1280 } });
    fresh.on('pageerror', (error) => errors.push(`${label}: ${error.message}`));
    return fresh;
  };
  /** Sends the recording with a note, waits until the panel names the file it was saved in, and reads it. */
  const sendRecording = async (target, note) => {
    const result = target.locator('.recording-result');
    const previous = (await result.isVisible()) ? await result.innerText() : '';
    await target.locator('.recording-panel textarea').fill(note);
    await target.getByRole('button', { name: 'Send recording' }).click();
    await target.waitForFunction(
      (before) => {
        const text = document.querySelector('.recording-result')?.textContent ?? '';
        return text !== before && text.startsWith('Saved on your computer: ');
      },
      previous,
      { timeout: 10000 }
    );
    return readSavedReport(await result.innerText());
  };

  await check('diagnostics: the lock-screen test plays both channels, and its recording shows both', async () => {
    const test = await recordingPage('lock-screen test');
    watchRequests(test, 'lock-screen test', failedRequests);
    await test.goto(`${BASE}/diagnostics`);
    const section = test.locator('.lock-screen-test');
    await section.getByRole('button', { exact: true, name: 'Start' }).click();
    await test.getByRole('button', { name: 'Send recording' }).waitFor({ timeout: 5000 });
    await test.waitForFunction(() => navigator.mediaSession.metadata?.title === 'Beeps (channel 0, 40 s)', null, { timeout: 10000 });
    assert.equal(await test.evaluate(() => navigator.mediaSession.playbackState), 'playing');
    await test.waitForTimeout(2500);
    const report = await sendRecording(test, 'e2e: both channels');
    const texts = report.events.map((event) => event.text);
    assert.ok(
      texts.includes('lock-screen test started: beeps on channel 0 (40 s), music on channel 1'),
      'the start of the test is not recorded'
    );
    const bothPlaying =
      /^channel 0: Beeps \(channel 0, 40 s\) \d+ ms playing; channel 1: background_music\S* \d+ ms playing; lock screen: playing, "Beeps \(channel 0, 40 s\)"$/;
    const positions = report.events.filter((event) => event.kind === 'position').map((event) => event.text);
    assert.ok(
      positions.some((text) => bothPlaying.test(text)),
      `no position line with both channels playing: ${positions.join(' | ')}`
    );

    // A second test on the same page ("Start again") is a recording of its own
    await section.getByRole('button', { name: 'Start again' }).click();
    await test.waitForTimeout(2500);
    assert.match(await test.locator('.recording-status').innerText(), /^● New recording: \d+ events?\./);
    const second = await sendRecording(test, 'e2e: started again');
    assert.equal(second.events.filter((event) => event.text.startsWith('lock-screen test started')).length, 1);
    await section.getByRole('button', { name: 'Stop' }).click();
    await test.waitForFunction(() => navigator.mediaSession.playbackState === 'none', null, { timeout: 5000 });
    await test.close();
  });

  await check('debug console: turning its event log off during a recording keeps audioq lines in the recording', async () => {
    const test = await recordingPage('event log');
    watchRequests(test, 'event log', failedRequests);
    await test.goto(`${BASE}/diagnostics`);
    const section = test.locator('.lock-screen-test');
    const toggle = test.getByRole('button', { name: /^audioq events/ });
    const shown = async () =>
      (await test.locator('.debug-console-message').allInnerTexts()).filter((line) => line.startsWith('audioq [channel'));
    await test.getByRole('button', { name: 'Show Debug Console' }).click();
    await toggle.click();
    assert.equal(await toggle.innerText(), 'audioq events: On');
    await section.getByRole('button', { exact: true, name: 'Start' }).click();
    await test.waitForTimeout(1500);
    assert.equal(await toggle.innerText(), 'audioq events: On', 'starting a recording changed what the console shows');
    assert.ok((await shown()).length > 0, 'the console shows no audioq events while its event log is on');

    // dispatchEvent: the recording panel may lie over part of the page; this check is about the log
    await toggle.dispatchEvent('click');
    assert.equal(await toggle.innerText(), 'audioq events: Off (still recorded)');
    const shownBefore = (await shown()).length;
    await section.getByRole('button', { name: 'Stop' }).dispatchEvent('click');
    await section.getByRole('button', { name: 'Start again' }).dispatchEvent('click');
    await test.waitForTimeout(2000);
    assert.equal((await shown()).length, shownBefore, 'the console still shows audioq events with its event log off');
    const report = await sendRecording(test, 'e2e: event log turned off');
    const afterStop = report.events.slice(report.events.findIndex((event) => event.text === 'lock-screen test stopped'));
    const recorded = afterStop.filter((event) => event.kind === 'audioq').map((event) => event.text);
    assert.ok(
      recorded.includes('audioq [channel 0] start'),
      `audioq lines recorded after the event log was turned off: ${recorded.join(' | ')}`
    );
    assert.ok(recorded.includes('audioq [channel 1] start'), 'no start of channel 1 in the recording');
    await test.close();
  });

  await check('debug console: a recording started while its event log is off says so on the button', async () => {
    const test = await recordingPage('event log label');
    watchRequests(test, 'event log label', failedRequests);
    await test.goto(`${BASE}/diagnostics`);
    await test.getByRole('button', { name: 'Show Debug Console' }).click();
    const toggle = test.getByRole('button', { name: /^audioq events/ });
    assert.equal(await toggle.innerText(), 'audioq events: Off');
    await test.locator('.lock-screen-test').getByRole('button', { exact: true, name: 'Start' }).click();
    await test.waitForTimeout(1000);
    assert.equal(await toggle.innerText(), 'audioq events: Off (still recorded)');
    assert.equal(
      await test.locator('.debug-console-message', { hasText: 'audioq [channel' }).count(),
      0,
      'the console shows events with its event log off'
    );
    await test.locator('.lock-screen-test').getByRole('button', { name: 'Stop' }).dispatchEvent('click');
    await test.close();
  });

  await check('session recording: when the send fails, the recording can be downloaded instead', async () => {
    const test = await recordingPage('download');
    // No computer to send to, as on the public address or with the server stopped
    await test.route('**/__qa', (route) => route.fulfill({ body: 'no', status: 500 }));
    await test.goto(`${BASE}/queue-management?record`);
    await test.getByRole('button', { exact: false, name: 'Add Sound To End Of Queue (Channel 0)' }).click();
    await test.waitForTimeout(800);
    await test.locator('.recording-panel textarea').fill('e2e: could not send');
    await test.getByRole('button', { name: 'Send recording' }).click();
    const result = test.locator('.recording-result');
    await result.waitFor({ timeout: 5000 });
    assert.match(await result.innerText(), /^Could not save \(HTTP 500\)\..*Download recording/);
    assert.equal(await test.locator('.recording-panel textarea').inputValue(), 'e2e: could not send', 'the note is kept for the download');
    const [download] = await Promise.all([test.waitForEvent('download'), test.getByRole('button', { name: 'Download recording' }).click()]);
    assert.match(download.suggestedFilename(), /^audioq-recording-.*\.json$/);
    const report = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    assert.equal(report.kind, 'session-recording');
    assert.equal(report.note, 'e2e: could not send');
    assert.ok(report.audioqVersion.startsWith('3.'), 'the download has no device and build information');
    assert.ok(
      report.events.some((event) => event.text === 'audioq [channel 0] start'),
      'the download has no events'
    );
    await test.waitForTimeout(1200);
    assert.match(await test.locator('.recording-status').innerText(), /^● New recording: \d+ events?\./);
    await test.close();
  });

  // The public build, served as GitHub Pages serves it: an address without a file is a 404 with
  // 404.html, which sends the browser to the app with the address in the query string.
  const site = await browser.newPage({ viewport: { height: 900, width: 1280 } });
  const siteRequests = [];
  site.on('pageerror', (error) => errors.push(`public site: ${error.message}`));
  watchRequests(site, 'public site', siteRequests);

  await check('public site: a deep link arrives through the 404 page with its query and hash, and the tab works', async () => {
    await site.goto(`${SITE}/playlist?x=1&z=2#y`);
    await site.waitForURL(`${SITE}/playlist?x=1&z=2#y`, { timeout: 5000 });
    assert.deepEqual(
      siteRequests.splice(0),
      [`public site: HTTP 404 for ${SITE}/playlist?x=1&z=2`],
      'GitHub Pages answers a deep link with 404.html'
    );
    await site.locator('.v3-panel').waitFor({ timeout: 5000 });
    assert.equal(await site.title(), 'Playlist - AudioQ Demo');
    assert.match(await site.locator('.footer-version').innerText(), /Package Version: 3\./);
    await site.getByRole('button', { name: 'Queue A Playlist (Channel 0)' }).click();
    await site.waitForTimeout(1500);
    assert.match((await site.locator('.v3-panel').innerText()).replace(/\s+/g, ' '), /Background Music 0:0\d \/ 2:47 · 1x · playing/);
    await site.getByRole('button', { name: 'Stop All Sounds' }).click();
  });

  await check('public site: no device-testing tools; their addresses show the first tab', async () => {
    await site.goto(`${SITE}/diagnostics`);
    await site.waitForURL(`${SITE}/queue-management`, { timeout: 5000 });
    assert.ok((await site.locator('.channel-section').count()) > 0, 'the first tab shows no examples');
    assert.equal(await site.getByText('Device Diagnostics').count(), 0, 'the footer links to the diagnostics page');
    await site.goto(`${SITE}/queue-management?record`);
    await site.locator('.channel-section').first().waitFor({ timeout: 5000 });
    await site.waitForTimeout(500);
    assert.equal(await site.getByRole('button', { name: 'Send recording' }).count(), 0, '?record starts a session recording');
    siteRequests.splice(
      0,
      siteRequests.length,
      ...siteRequests.filter((line) => !/HTTP 404 for \S+\/(diagnostics|queue-management\?record)$/.test(line))
    );
  });

  await check('public site: no failed requests', async () => assert.deepEqual(siteRequests, []));
  await site.close();

  await check('no page errors', async () => assert.deepEqual(errors, []));
  await check('no failed requests', async () => assert.deepEqual(failedRequests, []));

  await browser.close();
  server.close();
  siteServer.close();
  checks.forEach((line) => console.log(line));
  const failed = checks.filter((line) => line.startsWith('✖')).length;
  console.log(failed === 0 ? `${checks.length} checks passed` : `${failed} of ${checks.length} checks failed`);
  process.exit(failed === 0 ? 0 : 1);
})();
