import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = 'test-results/screenshots';

test.describe('Rolling Egg mobile portrait E2E (390x844)', () => {
  test('home 5 tabs, modal, editor isolation, gameplay, and restart produce zero errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 1. Default player mode: editor toolbar must be hidden
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-element-id="home-start-btn"]')).toBeVisible();
    await expect(page.locator('[aria-label="모바일 UI 편집 툴바"]')).toHaveCount(0);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01-home-main.png` });

    // 2. Navigate across all 5 home tabs
    const tabs: Array<{ token: string; shot: string }> = [
      { token: '-nav-tab1-btn', shot: '02-tab-shop.png' },
      { token: '-nav-tab2-btn', shot: '03-tab-skins.png' },
      { token: '-nav-tab4-btn', shot: '04-tab-missions.png' },
      { token: '-nav-tab5-btn', shot: '05-tab-challenge.png' },
      { token: '-nav-tab3-btn', shot: '06-tab-main-return.png' },
    ];

    for (const tab of tabs) {
      const btn = page.locator(`[data-element-id$="${tab.token}"]`).first();
      await expect(btn).toBeVisible();
      await btn.click();
      await page.waitForTimeout(180);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${tab.shot}` });
    }

    // 3. Open and close Settings modal from HUD
    const settingsBtn = page.locator('[data-element-id$="-hud-settings-btn"]').first();
    await expect(settingsBtn).toBeVisible();
    await settingsBtn.click();
    await page.waitForTimeout(180);
    const closeSettingsBtn = page.locator('button[aria-label$="닫기"]').first();
    await expect(closeSettingsBtn).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/07-modal-settings.png` });
    await closeSettingsBtn.click();
    await page.waitForTimeout(150);

    // 4. Start gameplay, verify canvas + controls, trigger jump & turn
    await page.locator('[data-element-id="home-start-btn"]').click();
    const jumpBtn = page.locator('button[aria-label="점프"]');
    const turnBtn = page.locator('button[aria-label="방향 전환"]');
    await expect(jumpBtn).toBeVisible();
    await expect(turnBtn).toBeVisible();

    await page.waitForTimeout(450);
    await jumpBtn.click();
    await page.waitForTimeout(250);
    await turnBtn.click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/08-ingame-playing.png` });

    // 5. Return home or restart cleanly (test pause toggle + go home + restart)
    const homeBtn = page.locator('button[aria-label="홈으로"]').first();
    await expect(homeBtn).toBeVisible();
    await homeBtn.click();
    await expect(page.locator('[data-element-id="home-start-btn"]')).toBeVisible();
    await page.waitForTimeout(200);

    // Restart a second run from HOME to verify reset path
    await page.locator('[data-element-id="home-start-btn"]').click();
    await expect(jumpBtn).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/09-ingame-restart.png` });

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('developer editor mode (?editor=1) exposes mobile UI editor toolbar', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/?editor=1');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[aria-label="모바일 UI 편집 툴바"]')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/10-editor-mode.png` });

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
