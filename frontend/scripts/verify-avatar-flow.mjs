import { chromium } from 'playwright';
import path from 'path';

async function run() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  const page = await context.newPage();

  console.log('1. Navigating to login...');
  await page.goto('http://localhost:3111/login');
  await page.waitForLoadState('networkidle');

  console.log('2. Logging in...');
  await page.fill('input[name="usernameOrEmail"]', 'admin@shdcorp.vn');
  await page.fill('input[name="password"]', 'Admin@123');
  await page.click('button[type="submit"]');

  await page.waitForTimeout(3000);
  console.log('Current URL after login submit:', page.url());

  console.log('3. Navigating to Student Directory...');
  await page.goto('http://localhost:3111/students?view=list');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(3000);

  const artifactDir = 'C:\\Users\\LOCLE\\.gemini\\antigravity\\brain\\84a43763-b431-45a8-b391-22917862da74';
  await page.screenshot({ path: path.join(artifactDir, 'students_avatar_datagrid.png') });
  console.log('Screenshot saved: students_avatar_datagrid.png');

  console.log('4. Testing Avatar Viewer Modal in DataGrid...');
  const avatarButton = page.locator('button[title="Nhấp để xem ảnh đại diện"]').first();
  const avatarCount = await avatarButton.count();
  console.log(`Avatar buttons in grid: ${avatarCount}`);
  if (avatarCount > 0) {
    await avatarButton.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(artifactDir, 'avatar_viewer_modal.png') });
    console.log('Screenshot saved: avatar_viewer_modal.png');

    await page.click('button[aria-label="Đóng"]');
    await page.waitForTimeout(500);
  }

  console.log('5. Testing Student Profile Drawer & Avatar Upload Card...');
  const editButton = page.locator('button[title="Chỉnh sửa hồ sơ"]').first();
  if (await editButton.count() > 0) {
    await editButton.click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(artifactDir, 'student_drawer_avatar_card.png') });
    console.log('Screenshot saved: student_drawer_avatar_card.png');

    console.log('6. Uploading 1:1 test avatar image...');
    const fileInput = page.locator('input[type="file"][accept*=".png"]');
    if (await fileInput.count() > 0) {
      const testImagePath = path.resolve('frontend/test_avatar_400x400.png');
      await fileInput.setInputFiles(testImagePath);
      await page.waitForTimeout(3000);

      await page.screenshot({ path: path.join(artifactDir, 'student_drawer_after_avatar_upload.png') });
      console.log('Screenshot saved: student_drawer_after_avatar_upload.png');

      const viewButton = page.locator('button:has-text("Xem ảnh")');
      if (await viewButton.count() > 0) {
        await viewButton.click();
        await page.waitForTimeout(1000);
        await page.screenshot({ path: path.join(artifactDir, 'avatar_viewer_after_upload.png') });
        console.log('Screenshot saved: avatar_viewer_after_upload.png');

        await page.click('button[aria-label="Đóng"]');
        await page.waitForTimeout(500);
      }
    }
  }

  await browser.close();
  console.log('Verification completed successfully!');
}

run().catch((err) => {
  console.error('Error during verification:', err);
  process.exit(1);
});
