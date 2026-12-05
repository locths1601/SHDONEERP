import { chromium } from 'playwright';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/LOCLE/.gemini/antigravity/brain/84a43763-b431-45a8-b391-22917862da74';
const BASE_URL = 'http://localhost:3111';

async function verifyInactiveCatalogsHidden() {
  console.log('--- Starting verification: Inactive Catalogs Hidden from UI ---');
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
    await page.waitForTimeout(3000);
    console.log(`   Logged in. Current URL: ${page.url()}`);

    console.log('2. Navigating to /students...');
    await page.goto(`${BASE_URL}/students`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    console.log(`   Navigated to students. Current URL: ${page.url()}`);

    // Wait for the button
    const addStudentBtn = page.getByRole('button', { name: /Thêm học viên/i });
    await addStudentBtn.waitFor({ state: 'visible', timeout: 10000 });
    console.log('3. Clicking "+ Thêm học viên" to open Drawer...');
    await addStudentBtn.click();
    await page.waitForTimeout(1500);

    // Tab 1: Thông tin chung
    console.log('4. Inspecting Tab 1: Thông tin chung...');
    const drawer = page.locator('[role="dialog"], .fixed.inset-y-0.right-0').first();
    await drawer.waitFor({ state: 'visible', timeout: 5000 });
    const drawerText = await drawer.innerText();
    
    const hasKiemThu = drawerText.includes('Kiểm thử');
    const hasNguonSale = drawerText.includes('Nguồn Sale');
    const hasNguonBietDenShd = drawerText.includes('Nguồn biết đến SHD');

    console.log(`   - "Kiểm thử" (IsActive = 0): Present? ${hasKiemThu} (Expected: FALSE)`);
    console.log(`   - "Nguồn Sale" (IsActive = 1): Present? ${hasNguonSale} (Expected: TRUE)`);
    console.log(`   - "Nguồn biết đến SHD" (IsActive = 1): Present? ${hasNguonBietDenShd} (Expected: TRUE)`);

    if (hasKiemThu) {
      throw new Error('FAIL: "Kiểm thử" is still displayed in Drawer Tab 1 even though its catalog is inactive!');
    }
    if (!hasNguonSale) {
      throw new Error('FAIL: "Nguồn Sale" should be displayed in Drawer Tab 1!');
    }

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'drawer_general_inactive_hidden.png'),
    });
    console.log('   Saved screenshot: drawer_general_inactive_hidden.png');

    // Tab 3: Địa chỉ & Liên hệ
    console.log('5. Switching to Tab 3: Địa chỉ & Liên hệ...');
    const tab3Btn = page.getByRole('button', { name: /Địa chỉ & Liên hệ/i });
    await tab3Btn.click();
    await page.waitForTimeout(1000);

    const drawerTab3Text = await drawer.innerText();
    const hasNgayLenCongTy = drawerTab3Text.includes('Ngày lên công ty');
    const hasLichSuLienHe = drawerTab3Text.includes('Lịch sử liên hệ học viên');

    console.log(`   - "Ngày lên công ty" (IsActive = 0): Present? ${hasNgayLenCongTy} (Expected: FALSE)`);
    console.log(`   - "Lịch sử liên hệ học viên": Present? ${hasLichSuLienHe} (Expected: TRUE)`);

    if (hasNgayLenCongTy) {
      throw new Error('FAIL: "Ngày lên công ty" is still displayed in Drawer Tab 3 even though its catalog is inactive!');
    }
    if (!hasLichSuLienHe) {
      throw new Error('FAIL: "Lịch sử liên hệ học viên" should be displayed in Drawer Tab 3!');
    }

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'drawer_contact_inactive_hidden.png'),
    });
    console.log('   Saved screenshot: drawer_contact_inactive_hidden.png');

    // Close Drawer by navigating freshly to /students for Quick Entry test
    console.log('6. Navigating to /students for Quick Entry Excel test...');
    await page.goto(`${BASE_URL}/students`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    // Test Case 2: Nhập nhanh Excel
    console.log('7. Switching to "Nhập nhanh Excel"...');
    const quickEntryBtn = page.locator('button:has-text("Nhập nhanh Excel")');
    await quickEntryBtn.click();
    await page.waitForTimeout(2000);

    const gridText = await page.locator('body').innerText();
    const gridHasKiemThu = gridText.includes('Kiểm thử');
    const gridHasNgayLenCongTy = gridText.includes('Ngày lên công ty');
    const gridHasNguonSale = gridText.includes('Nguồn Sale');
    const gridHasLichSuLienHe = gridText.includes('Lịch sử liên hệ');

    console.log(`   - Grid "Kiểm thử" (IsActive = 0): Present? ${gridHasKiemThu} (Expected: FALSE)`);
    console.log(`   - Grid "Ngày lên công ty" (IsActive = 0): Present? ${gridHasNgayLenCongTy} (Expected: FALSE)`);
    console.log(`   - Grid "Nguồn Sale" (IsActive = 1): Present? ${gridHasNguonSale} (Expected: TRUE)`);
    console.log(`   - Grid "Lịch sử liên hệ": Present? ${gridHasLichSuLienHe} (Expected: TRUE)`);

    if (gridHasKiemThu) {
      throw new Error('FAIL: "Kiểm thử" column is displayed in Quick Entry Grid!');
    }
    if (gridHasNgayLenCongTy) {
      throw new Error('FAIL: "Ngày lên công ty" column is displayed in Quick Entry Grid!');
    }
    if (!gridHasNguonSale) {
      throw new Error('FAIL: "Nguồn Sale" column should be displayed in Quick Entry Grid!');
    }

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'quick_entry_inactive_hidden.png'),
    });
    console.log('   Saved screenshot: quick_entry_inactive_hidden.png');

    console.log('====================================================');
    console.log('SUCCESS: All inactive catalogs are completely hidden from UI in Student Directory!');
    console.log('====================================================');
  } catch (err) {
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'verification_error.png'),
    });
    console.log('Error captured to verification_error.png');
    throw err;
  } finally {
    await browser.close();
  }
}

verifyInactiveCatalogsHidden().catch((err) => {
  console.error(err);
  process.exit(1);
});
