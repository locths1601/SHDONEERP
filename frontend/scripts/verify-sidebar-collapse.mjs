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

  const artifactDir = 'C:\\Users\\LOCLE\\.gemini\\antigravity\\brain\\84a43763-b431-45a8-b391-22917862da74';

  console.log('1. Navigating to login...');
  await page.goto('http://localhost:3111/login');
  await page.waitForLoadState('networkidle');

  console.log('2. Logging in...');
  await page.fill('input[name="usernameOrEmail"]', 'admin@shdcorp.vn');
  await page.fill('input[name="password"]', 'Admin@123');
  await page.click('button[type="submit"]');

  await page.waitForTimeout(2500);

  console.log('3. Navigating to Student Directory...');
  await page.goto('http://localhost:3111/students?view=list');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // Measure sidebar width in expanded mode
  const sidebar = page.locator('aside');
  const expandedBox = await sidebar.boundingBox();
  console.log('Sidebar width (Expanded):', expandedBox?.width);

  await page.screenshot({ path: path.join(artifactDir, 'sidebar_expanded.png') });
  console.log('Saved screenshot: sidebar_expanded.png');

  // Click the collapse button
  console.log('4. Clicking collapse sidebar button...');
  const collapseButton = page.locator('button[aria-label="Thu gọn cây menu"]');
  await collapseButton.click();
  await page.waitForTimeout(600); // Wait for transition-all duration-300

  const collapsedBox = await sidebar.boundingBox();
  console.log('Sidebar width (Collapsed):', collapsedBox?.width);

  await page.screenshot({ path: path.join(artifactDir, 'sidebar_collapsed.png') });
  console.log('Saved screenshot: sidebar_collapsed.png');

  // Hover over student directory nav icon in collapsed mode to check tooltip
  console.log('5. Hovering over student directory icon to verify tooltip...');
  const studentNavIcon = page.locator('aside a[href="/students"]');
  await studentNavIcon.hover();
  await page.waitForTimeout(500);

  await page.screenshot({ path: path.join(artifactDir, 'sidebar_collapsed_tooltip.png') });
  console.log('Saved screenshot: sidebar_collapsed_tooltip.png');

  // Test keyboard shortcut Ctrl+B to expand back
  console.log('6. Pressing Ctrl+B to expand sidebar back...');
  await page.keyboard.press('Control+b');
  await page.waitForTimeout(600);

  const reExpandedBox = await sidebar.boundingBox();
  console.log('Sidebar width after Ctrl+B (Expanded):', reExpandedBox?.width);

  // Test collapse from top header button
  console.log('7. Clicking collapse button in top Header...');
  const topHeaderCollapseBtn = page.locator('header button[aria-label="Thu gọn thanh menu"]');
  await topHeaderCollapseBtn.click();
  await page.waitForTimeout(600);

  const reCollapsedBox = await sidebar.boundingBox();
  console.log('Sidebar width after top header button click (Collapsed):', reCollapsedBox?.width);

  await page.screenshot({ path: path.join(artifactDir, 'sidebar_toggle_complete.png') });
  console.log('Saved screenshot: sidebar_toggle_complete.png');

  await browser.close();
  console.log('Verification of sidebar collapse feature completed successfully!');
}

run().catch((err) => {
  console.error('Error during verification:', err);
  process.exit(1);
});
