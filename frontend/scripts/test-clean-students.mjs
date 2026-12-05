import { chromium } from 'playwright';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/LOCLE/.gemini/antigravity/brain/84a43763-b431-45a8-b391-22917862da74';
const BASE_URL = 'http://localhost:3111';

async function testDirectStudentEntry() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  try {
    console.log('1. Logging in as admin@shdcorp.vn...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.fill('input[name="usernameOrEmail"]', 'admin@shdcorp.vn');
    await page.fill('input[name="password"]', 'Admin@123');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(2000);

    console.log('2. Navigating directly to /students (Direct end-user entry)...');
    await page.goto(`${BASE_URL}/students`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    // Verify that student-verify-anchor is NOT in the DOM
    const bannerCount = await page.locator('[data-onboarding-id="student-verify-anchor"]').count();
    console.log(`Banner count on direct entry: ${bannerCount} (Expected: 0)`);
    if (bannerCount !== 0) {
      throw new Error(`Expected bannerCount to be 0, but got ${bannerCount}`);
    }

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'students_clean_enduser_view.png'),
      fullPage: false,
    });
    console.log('Saved screenshot: students_clean_enduser_view.png');
    console.log('SUCCESS: Banner is completely hidden from direct student entry!');
  } finally {
    await browser.close();
  }
}

testDirectStudentEntry().catch((err) => {
  console.error(err);
  process.exit(1);
});
