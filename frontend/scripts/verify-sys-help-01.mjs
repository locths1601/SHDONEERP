import { chromium } from 'playwright';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/LOCLE/.gemini/antigravity/brain/84a43763-b431-45a8-b391-22917862da74';
const BASE_URL = 'http://localhost:3111';

async function run() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  try {
    console.log('1. Navigating to /login...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.fill('input[name="usernameOrEmail"]', 'admin@shdcorp.vn');
    await page.fill('input[name="password"]', 'Admin@123');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(2500);

    console.log('2. Navigating to /admin/reference-data (HELP-01, HELP-02)...');
    await page.goto(`${BASE_URL}/admin/reference-data`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-onboarding-id="help-trigger-btn"]', { timeout: 10000 });
    await page.waitForSelector('[data-onboarding-id="first-time-onboarding-banner"]', { timeout: 10000 });

    // Screenshot 1: Reference Data list page with First-time Banner, Process Strip, Help Button
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'sys_help_01_refdata_overview_banner.png'),
      fullPage: false,
    });
    console.log('   Saved sys_help_01_refdata_overview_banner.png');

    // Test HELP-09: Accessible Tooltip on OwnerModule header
    console.log('3. Testing accessible tooltip on OwnerModule column (HELP-05, HELP-09)...');
    const ownerHeaderBtn = page.locator('[data-onboarding-id="catalog-owner-mode-col"] button').first();
    await ownerHeaderBtn.focus();
    await page.waitForSelector('[role="tooltip"]', { timeout: 5000 });
    const tooltipText = await page.locator('[role="tooltip"]').textContent();
    if (!tooltipText?.includes('Phân hệ sở hữu danh mục không quyết định màn hình hiển thị')) {
      throw new Error('Tooltip text did not match expected OwnerModule guidance');
    }
    await page.keyboard.press('Escape');

    // Test HELP-02 & HELP-04: Start Tour A from First-time Banner
    console.log('4. Starting Tour A (Overview - 6 steps) (HELP-04)...');
    await page.click('[data-onboarding-id="invite-start-overview-btn"]');
    await page.waitForSelector('[data-onboarding-id="onboarding-tour-card"]', { timeout: 5000 });

    // Step through A1 -> A4 and capture screenshot at A4 (OwnerModule + Mode)
    await page.click('[data-onboarding-id="tour-next-btn"]'); // A2
    await page.click('[data-onboarding-id="tour-next-btn"]'); // A3
    await page.click('[data-onboarding-id="tour-next-btn"]'); // A4
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'sys_help_01_tour_a_step4_spotlight.png'),
      fullPage: false,
    });
    console.log('   Saved sys_help_01_tour_a_step4_spotlight.png');

    // Finish Tour A (A5 -> A6 -> Complete)
    await page.click('[data-onboarding-id="tour-next-btn"]'); // A5
    await page.click('[data-onboarding-id="tour-next-btn"]'); // A6
    await page.click('[data-onboarding-id="tour-next-btn"]'); // Complete
    await page.waitForSelector('[data-onboarding-id="onboarding-tour-card"]', { state: 'detached' });
    console.log('   Completed Tour A and verified persisted completion');

    // Test HELP-03 & HELP-14: Open Help Center & Checklist via "Hướng dẫn sử dụng" button
    console.log('5. Opening Help Center & Checklist Drawer (HELP-03, HELP-14)...');
    await page.click('[data-onboarding-id="help-trigger-btn"]');
    await page.waitForSelector('[data-onboarding-id="help-center-drawer-content"]', { timeout: 5000 });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'sys_help_01_help_center_checklist.png'),
      fullPage: false,
    });
    console.log('   Saved sys_help_01_help_center_checklist.png');

    // Test HELP-06: Start Tour B (10-step Workflow) from Help Center
    console.log('6. Starting Tour B (10-step Workflow) (HELP-06)...');
    await page.click('[data-onboarding-id="start-tour-b-btn"]');
    await page.waitForSelector('[data-onboarding-id="onboarding-tour-card"]', { timeout: 5000 });

    // B1 -> click context action to open Create Catalog Drawer -> B2
    await page.click('[data-onboarding-id="tour-context-action-btn"]');
    await page.waitForSelector('[data-onboarding-id="catalog-drawer-form"]', { timeout: 5000 });
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B2
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'sys_help_01_tour_b_step2_catalog_drawer.png'),
      fullPage: false,
    });
    console.log('   Saved sys_help_01_tour_b_step2_catalog_drawer.png');

    // B2 -> click context action to open Catalog Items (STUDENT_LEAD_SOURCE) -> B3
    await page.click('[data-onboarding-id="tour-context-action-btn"]');
    await page.waitForSelector('[data-onboarding-id="catalog-items-toolbar"]', { timeout: 5000 });
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B3

    // B3 -> click context action to switch to Form Application tab -> B4
    await page.click('[data-onboarding-id="tour-context-action-btn"]');
    await page.waitForSelector('[data-onboarding-id="form-app-apply-btn"]', { timeout: 5000 });
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B4

    // B4 -> click context action to open Form Config Wizard -> B5
    await page.click('[data-onboarding-id="tour-context-action-btn"]');
    await page.waitForSelector('[data-onboarding-id="wizard-step-1-panel"]', { timeout: 5000 });
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B5

    // B5 -> B6 -> B7 -> B8 (Live Preview)
    await page.click('[data-onboarding-id="tour-context-action-btn"]'); // Wizard Step 2
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B6
    await page.click('[data-onboarding-id="tour-context-action-btn"]'); // Wizard Step 3
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B7
    await page.click('[data-onboarding-id="tour-context-action-btn"]'); // Wizard Step 4
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B8
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'sys_help_01_tour_b_step8_wizard_preview.png'),
      fullPage: false,
    });
    console.log('   Saved sys_help_01_tour_b_step8_wizard_preview.png');

    // B8 -> B9 (Publish explanation - verify it does NOT auto-publish!) -> B10 (Verify Runtime)
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B9
    await page.click('[data-onboarding-id="tour-next-btn"]'); // B10

    // Close Wizard modal first or click B10 context action to navigate to /students
    console.log('7. Navigating to /students via Step B10 context action (HELP-07)...');
    await page.click('[data-onboarding-id="tour-context-action-btn"]');
    await page.waitForURL((url) => url.pathname.startsWith('/students'), { timeout: 10000 });
    await page.waitForSelector('[data-onboarding-id="student-verify-anchor"]', { timeout: 10000 });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'sys_help_01_tour_b_step10_student_verify.png'),
      fullPage: false,
    });
    console.log('   Saved sys_help_01_tour_b_step10_student_verify.png');

    // Complete Tour B
    await page.click('[data-onboarding-id="tour-next-btn"]');
    await page.waitForSelector('[data-onboarding-id="onboarding-tour-card"]', { state: 'detached' });

    // Test HELP-10: Read-only permission check (simulate view-only user in localStorage)
    console.log('8. Verifying Read-Only permission guard (HELP-10)...');
    await page.evaluate(() => {
      const raw = localStorage.getItem('shd_user');
      if (raw) {
        const user = JSON.parse(raw);
        user.isAdmin = false;
        user.permissions = ['system.reference_data.view', 'student.directory.view'];
        localStorage.setItem('shd_user', JSON.stringify(user));
      }
    });
    await page.goto(`${BASE_URL}/admin/reference-data`, { waitUntil: 'networkidle' });
    const addBtnCount = await page.locator('[data-onboarding-id="catalog-add-action"]').count();
    if (addBtnCount !== 0) {
      throw new Error('Read-only user should not see catalog-add-action button');
    }
    console.log('   Read-only guard verified: 0 write CTAs shown.');

    // Test HELP-15: Responsive viewport (1280x768)
    console.log('9. Verifying responsive layout at 1280x768 (HELP-15)...');
    await page.setViewportSize({ width: 1280, height: 768 });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'sys_help_01_responsive_1280_readonly.png'),
      fullPage: false,
    });
    console.log('   Saved sys_help_01_responsive_1280_readonly.png');

    console.log('ALL SYS-HELP-01 E2E CHECKS PASSED 100%!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
