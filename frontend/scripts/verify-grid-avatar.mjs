import { chromium } from 'playwright';
import path from 'path';

async function run() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });

  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });

  await page.goto('http://localhost:3111/login');
  await page.fill('input[name="usernameOrEmail"]', 'admin@shdcorp.vn');
  await page.fill('input[name="password"]', 'Admin@123');
  await page.click('button[type="submit"]');

  await page.waitForTimeout(2500);
  await page.goto('http://localhost:3111/students?view=list');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  const artifactDir = 'C:\\Users\\LOCLE\\.gemini\\antigravity\\brain\\84a43763-b431-45a8-b391-22917862da74';
  await page.screenshot({ path: path.join(artifactDir, 'students_datagrid_with_uploaded_avatar.png') });
  console.log('Saved students_datagrid_with_uploaded_avatar.png');

  await browser.close();
}

run();
