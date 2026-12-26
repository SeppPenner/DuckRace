import { type Page, devices, expect, test } from '@playwright/test';

interface HookState {
  mode: string;
  phase: string;
  track: string;
  time: number;
  laps: number;
  karts: number;
  projectiles: number;
  hazards: number;
  itemMode: string;
  language: string;
  fps: number;
  audio: { context: string; music: boolean; engine: boolean };
  player: {
    character: string;
    place: number;
    lap: number;
    speed: number;
    item: string | null;
    items: string[];
    finished: boolean;
    x: number;
    z: number;
    heading: number;
    drifting: boolean;
  } | null;
}

declare global {
  interface Window {
    __duckrace?: {
      state(): HookState;
      setTimeScale(scale: number): void;
      setAutopilot(enabled: boolean): void;
      giveItem(item: string): void;
      useItem(item: string): void;
    };
  }
}

function state(page: Page): Promise<HookState> {
  return page.evaluate(() => window.__duckrace!.state());
}

/** Collects console errors and uncaught exceptions of a page. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function waitForRacing(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__duckrace?.state().phase === 'racing' && window.__duckrace.state().mode === 'race', null, {
    timeout: 30_000,
  });
}

test('shows the menu with six ducks and a living 3D scene', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  const menu = page.getByTestId('menu');
  await expect(menu).toBeVisible({ timeout: 30_000 });
  await expect(menu.locator('.character')).toHaveCount(6);
  await expect(menu.locator('.character.selected')).toHaveCount(1);
  await expect(page.getByTestId('start')).toBeVisible();
  await page.waitForFunction(() => (window.__duckrace?.state().time ?? 0) > 1);

  // The demo race runs behind the menu: two screenshots a moment apart differ,
  // and a rendered scene does not compress down to a blank image.
  const canvas = page.locator('canvas.game-canvas');
  const first = await canvas.screenshot();
  await page.waitForTimeout(700);
  const second = await canvas.screenshot();
  expect(first.equals(second)).toBe(false);
  expect(first.length).toBeGreaterThan(40_000);
  expect(errors).toEqual([]);
});

test('starts a race with the chosen duck and drives', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?quality=low');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await page.locator('.character[data-id="kiki"]').click();
  await expect(page.locator('.character[data-id="kiki"]')).toHaveClass(/selected/);
  await page.locator('.difficulty button[data-value="easy"]').click();
  await page.locator('.laps button[data-value="1"]').click();
  await page.getByTestId('start').click();

  await expect(page.getByTestId('hud')).toBeVisible();
  await expect(page.getByTestId('menu')).toBeHidden();
  let current = await state(page);
  expect(current.mode).toBe('race');
  expect(current.player?.character).toBe('kiki');
  expect(current.laps).toBe(1);
  await expect(page.getByTestId('countdown')).toHaveText(/[321]|LOS!/, { timeout: 10_000 });

  await waitForRacing(page);
  const start = await state(page);
  // Clicking start is a user gesture, so the synthesised sound is allowed to run.
  expect(start.audio).toEqual({ context: 'running', music: true, engine: true });
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => (window.__duckrace?.state().player?.speed ?? 0) > 15, null, { timeout: 20_000 });
  await page.keyboard.up('ArrowUp');
  current = await state(page);
  const moved = Math.hypot(current.player!.x - start.player!.x, current.player!.z - start.player!.z);
  expect(moved).toBeGreaterThan(5);
  await expect(page.getByTestId('lap')).toHaveText('RUNDE 1/1');
  expect(errors).toEqual([]);
});

test('pauses and resumes with Escape', async ({ page }) => {
  await page.goto('/?autostart=1&quality=low');
  await waitForRacing(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause')).toBeVisible();
  const paused = await state(page);
  expect(paused.mode).toBe('paused');
  expect(paused.audio.music).toBe(false);
  await page.waitForTimeout(500);
  expect((await state(page)).time).toBe(paused.time);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause')).toBeHidden();
  await page.waitForFunction((t) => (window.__duckrace?.state().time ?? 0) > t, paused.time);
});

test('drifts with Space after a click on the sound button', async ({ page }) => {
  await page.goto('/?autostart=1&quality=low');
  await waitForRacing(page);
  const mute = page.locator('.mute-button');
  await mute.click();
  const icon = (await mute.textContent()) ?? '';
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => (window.__duckrace?.state().player?.speed ?? 0) > 20, null, { timeout: 20_000 });
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.__duckrace?.state().player?.drifting === true, null, { timeout: 5_000 });
  await page.keyboard.up('Space');
  await expect(mute).toHaveText(icon);
});

test('is silent in the background and pauses the race', async ({ page }) => {
  await page.goto('/?quality=low');
  await page.getByTestId('start').click({ timeout: 30_000 });
  await waitForRacing(page);
  await page.waitForFunction(() => window.__duckrace?.state().audio.context === 'running');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => window.__duckrace?.state().audio.context === 'suspended');
  expect((await state(page)).mode).toBe('paused');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => window.__duckrace?.state().audio.context === 'running');
});

test('fires an item', async ({ page }) => {
  await page.goto('/?autostart=1&quality=low');
  await waitForRacing(page);
  await page.evaluate(() => window.__duckrace!.giveItem('balloon'));
  await expect(page.getByTestId('item-slot')).toHaveClass(/ready/);
  await page.keyboard.down('ArrowUp');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__duckrace?.state().player?.item === null);
  await page.evaluate(() => window.__duckrace!.giveItem('duckweed'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window.__duckrace?.state().hazards ?? 0) > 0);
  await page.keyboard.up('ArrowUp');
});

test('finishes a race on autopilot, shows the results and restarts', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackErrors(page);
  await page.goto('/?autostart=1&autopilot=1&laps=1&speed=8&quality=low&seed=4');
  const results = page.getByTestId('results');
  await expect(results).toBeVisible({ timeout: 120_000 });
  await expect(results.locator('tr')).toHaveCount(6);
  await expect(results.locator('tr.me')).toHaveCount(1);
  const finished = await state(page);
  expect(finished.mode).toBe('results');
  expect(finished.player?.finished).toBe(true);

  await page.getByTestId('again').click();
  await expect(results).toBeHidden();
  expect((await state(page)).mode).toBe('race');

  await waitForRacing(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('pause').getByText('Hauptmenü').click();
  await expect(page.getByTestId('menu')).toBeVisible();
  expect((await state(page)).mode).toBe('menu');
  expect(errors).toEqual([]);
});

test('remembers the settings and the sound switch', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await page.locator('.quality button[data-value="low"]').click();
  await page.locator('.character[data-id="bruno"]').click();
  const mute = page.locator('.mute-button');
  const before = await mute.textContent();
  await mute.click();
  await expect(mute).not.toHaveText(before ?? '');
  await page.reload();
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.quality button[data-value="low"]')).toHaveClass(/active/);
  await expect(page.locator('.character[data-id="bruno"]')).toHaveClass(/selected/);
  await expect(page.locator('.mute-button')).not.toHaveText(before ?? '');
});

test('shows URL overrides in the menu without storing them', async ({ page }) => {
  await page.goto('/?laps=5&difficulty=hard');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.laps button[data-value="5"]')).toHaveClass(/active/);
  await expect(page.locator('.difficulty button[data-value="hard"]')).toHaveClass(/active/);
  await page.goto('/');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.laps button[data-value="3"]')).toHaveClass(/active/);
});

test('lets Enter activate a focused menu button instead of starting a race', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await page.locator('.character[data-id="frieda"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.character[data-id="frieda"]')).toHaveClass(/selected/);
  expect((await state(page)).mode).toBe('menu');
  await page.locator('body').click({ position: { x: 1100, y: 300 } });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('hud')).toBeVisible();
  expect((await state(page)).player?.character).toBe('frieda');
});

test('races on the sunset track picked in the menu', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?quality=low');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await page.locator('.track[data-id="mill-sunset"]').click();
  await expect(page.locator('.track[data-id="mill-sunset"]')).toHaveClass(/selected/);
  // The demo behind the menu switches to the picked track right away.
  expect((await state(page)).track).toBe('mill-sunset');
  await page.getByTestId('start').click();
  await waitForRacing(page);
  expect((await state(page)).track).toBe('mill-sunset');
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => (window.__duckrace?.state().player?.speed ?? 0) > 15, null, { timeout: 20_000 });
  await page.keyboard.up('ArrowUp');

  // Back to the park: the cached world of the first track comes back.
  await page.keyboard.press('Escape');
  await page.getByTestId('pause').getByText('Hauptmenü').click();
  await page.locator('.track[data-id="pond-park"]').click();
  await page.getByTestId('start').click();
  await waitForRacing(page);
  expect((await state(page)).track).toBe('pond-park');
  expect(errors).toEqual([]);
});

test('shows the stored best time at the track', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('duckrace.records', JSON.stringify({ 'mill-sunset': { race: 101.5, lap: 32.25 } }));
  });
  await page.goto('/');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.track[data-id="mill-sunset"] .track-best')).toHaveText('Bestzeit 1:41.50');
  await expect(page.locator('.track[data-id="pond-park"] .track-best')).toHaveText('');
});

test('does not set records on autopilot', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?autostart=1&autopilot=1&laps=1&speed=8&quality=low&seed=6');
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('record')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('duckrace.records'))).toBeNull();
});

test('floods the race with items in the ultra mode', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?quality=low&speed=3');
  await expect(page.getByTestId('menu')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('item-mode').locator('button[data-value="ultra"]').click();
  await expect(page.getByTestId('item-mode').locator('button[data-value="ultra"]')).toHaveClass(/active/);
  await page.getByTestId('start').click();
  await waitForRacing(page);
  await expect(page.getByTestId('ultra-badge')).toBeVisible();
  expect((await state(page)).itemMode).toBe('ultra');

  // Free items keep coming, the player holds three of them and sees the two after the first one.
  await page.waitForFunction(() => window.__duckrace?.state().player?.items.length === 3, null, { timeout: 30_000 });
  await expect(page.getByTestId('item-queue').locator('.ready')).toHaveCount(2);
  await page.evaluate(() => window.__duckrace!.setTimeScale(0.5));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window.__duckrace?.state().player?.items.length ?? 3) < 3, null, { timeout: 5_000 });

  // The choice is stored like the other settings.
  await page.keyboard.press('Escape');
  await page.getByTestId('pause').getByText('Hauptmenü').click();
  await page.reload();
  await expect(page.getByTestId('item-mode').locator('button[data-value="ultra"]')).toHaveClass(/active/, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('switches the language to English and keeps it', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?quality=low');
  await expect(page.getByTestId('start')).toHaveText("Los geht's!", { timeout: 30_000 });
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.getByTestId('language').locator('button[data-value="en"]').click();
  await expect(page.getByTestId('start')).toHaveText("Let's go!");
  await expect(page.locator('.track[data-id="pond-park"] .track-name')).toHaveText('Duck Pond Park');
  await expect(page.locator('.character[data-id="edgar"] .character-name')).toHaveText('Edgar the Drake');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect((await state(page)).language).toBe('en');

  await page.reload();
  await expect(page.getByTestId('start')).toHaveText("Let's go!", { timeout: 30_000 });
  await page.getByTestId('start').click();
  await expect(page.getByTestId('lap')).toHaveText('LAP 1/3');
  await waitForRacing(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause').locator('h2')).toHaveText('Paused');
  expect(errors).toEqual([]);
});

test.describe('in an English browser', () => {
  test.use({ locale: 'en-US' });

  test('speaks English on the first visit and German for ?lang=de only', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('start')).toHaveText("Let's go!", { timeout: 30_000 });
    await page.goto('/?lang=de');
    await expect(page.getByTestId('start')).toHaveText("Los geht's!", { timeout: 30_000 });
    await page.locator('.character[data-id="kiki"]').click();
    await page.goto('/');
    await expect(page.getByTestId('start')).toHaveText("Let's go!", { timeout: 30_000 });
    await expect(page.locator('.character[data-id="kiki"]')).toHaveClass(/selected/);

    // Clicking the language that came from the URL makes it the stored choice.
    await page.goto('/?lang=de');
    await page.getByTestId('language').locator('button[data-value="de"]').click();
    await page.goto('/');
    await expect(page.getByTestId('start')).toHaveText("Los geht's!", { timeout: 30_000 });
  });
});

test.describe('on a phone', () => {
  const phone = devices['Pixel 7 landscape'];
  // The browser type comes from the project, a describe block cannot switch it.
  test.use({
    viewport: phone.viewport,
    userAgent: phone.userAgent,
    deviceScaleFactor: phone.deviceScaleFactor,
    isMobile: phone.isMobile,
    hasTouch: phone.hasTouch,
  });

  test('fires an item on a tap that is shorter than a frame', async ({ page }) => {
    await page.goto('/?autostart=1&quality=low');
    await waitForRacing(page);
    await page.evaluate(() => {
      window.__duckrace!.giveItem('shield');
      const button = document.querySelector('.touch button[data-key="item"]')!;
      button.dispatchEvent(new PointerEvent('pointerdown', { cancelable: true }));
      button.dispatchEvent(new PointerEvent('pointerup', { cancelable: true }));
    });
    await page.waitForFunction(() => window.__duckrace?.state().player?.items.length === 0, null, { timeout: 5_000 });
  });

  test('shows the whole way on in the results', async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto('/?autostart=1&autopilot=1&laps=1&speed=8&quality=low&seed=4');
    await expect(page.getByTestId('results')).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId('again')).toBeInViewport({ ratio: 1 });
    const title = (await page.getByTestId('results').locator('h2').boundingBox())!;
    const mute = (await page.locator('.mute-button').boundingBox())!;
    const apart = mute.x >= title.x + title.width || mute.y >= title.y + title.height;
    expect(apart).toBe(true);
  });

  test('shows touch buttons, accelerates on its own and steers by touch', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/?quality=low');
    await expect(page.getByTestId('start')).toBeInViewport({ timeout: 30_000 });
    await page.getByTestId('start').tap();
    await waitForRacing(page);
    const pad = page.locator('.touch');
    await expect(pad).toBeVisible();
    await page.waitForFunction(() => (window.__duckrace?.state().player?.speed ?? 0) > 15, null, { timeout: 20_000 });
    // Holding the right button over several steps turns the kart to the right (growing heading).
    const right = page.locator('.touch button[data-key="right"]');
    const headingBefore = (await state(page)).player!.heading;
    await right.dispatchEvent('pointerdown');
    await page.waitForFunction((h) => (window.__duckrace?.state().player?.heading ?? h) > h + 0.25, headingBefore, { timeout: 10_000 });
    await right.dispatchEvent('pointerup');

    const before = await state(page);
    await page.locator('.touch button[data-key="brake"]').dispatchEvent('pointerdown');
    await page.waitForFunction((v) => (window.__duckrace?.state().player?.speed ?? 99) < v, before.player!.speed - 5, { timeout: 10_000 });
    await page.locator('.touch button[data-key="brake"]').dispatchEvent('pointerup');
    expect(errors).toEqual([]);
  });
});
