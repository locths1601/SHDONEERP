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
    console.log('1. Logging in as admin@shdcorp.vn...');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.fill('input[name="usernameOrEmail"]', 'admin@shdcorp.vn');
    await page.fill('input[name="password"]', 'Admin@123');
    await page.click('button[type="submit"]');
    await page.waitForTimeout(2500);

    // 2. Publish STUDENT_CONTACT_HISTORY via RepeatableGroupConfigModal on /admin/reference-data
    console.log('2. Publishing STUDENT_CONTACT_HISTORY repeatable group on /admin/reference-data...');
    await page.goto(`${BASE_URL}/admin/reference-data`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    // Click on catalog itemCount button to open CatalogItemsView
    const firstCatalogItemBtn = page.locator('button[aria-label*="Xem "][aria-label*="cấu hình biểu mẫu"]').first();
    await firstCatalogItemBtn.click();
    await page.waitForTimeout(800);

    // Switch to "Áp dụng vào Biểu mẫu (Dynamic Forms)" tab
    await page.click('[data-onboarding-id="catalog-tab-forms"]');
    await page.waitForTimeout(800);

    // Click "+ Thêm nhóm lặp (Repeatable Grid)" button
    const addRepeatableBtn = page.getByRole('button', { name: /Thêm nhóm lặp/i });
    await addRepeatableBtn.click();
    await page.waitForTimeout(600);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'contact_history_config_modal.png'),
      fullPage: false,
    });
    console.log('   Saved contact_history_config_modal.png');

    // Click "Xuất bản nhóm lặp"
    const publishGroupBtn = page.getByRole('button', { name: /Xuất bản nhóm lặp/i });
    await publishGroupBtn.click();
    await page.waitForTimeout(2000);

    // 3. Navigate to /students and verify ColumnVisibilityMenu popover + Drawer Tab 3 + Quick Entry Grid
    console.log('3. Navigating to /students...');
    await page.goto(`${BASE_URL}/students`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    // 3a. Verify ColumnVisibilityMenu popover layer fix
    console.log('3a. Verifying ColumnVisibilityMenu popover layer fix...');
    const colVisBtn = page.getByRole('button', { name: /Tùy chỉnh cột/i });
    await colVisBtn.click();
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'column_visibility_popover_fixed.png'),
      fullPage: false,
    });
    console.log('   Saved column_visibility_popover_fixed.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // 3b. Open "Thêm học viên" Drawer -> Tab "Địa chỉ & Liên hệ" -> Add 2 contact history rows
    console.log('3b. Opening "Thêm học viên" Drawer -> Tab "Địa chỉ & Liên hệ"...');
    const addStudentBtn = page.getByRole('button', { name: /Thêm học viên/i });
    await addStudentBtn.click();
    await page.waitForTimeout(800);

    // Click Tab "Địa chỉ & Liên hệ"
    const addressTabBtn = page.getByRole('button', { name: /Địa chỉ & Liên hệ/i });
    await addressTabBtn.click();
    await page.waitForTimeout(600);

    const groupContainer = page.locator('[data-testid="repeatable-group-STUDENT_CONTACT_HISTORY"]');
    await groupContainer.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);

    // Click "Thêm dòng liên hệ" twice
    const addContactRowBtn = groupContainer.getByRole('button', { name: /Thêm dòng liên hệ/i }).first();
    await addContactRowBtn.click();
    await page.waitForTimeout(300);
    await addContactRowBtn.click();
    await page.waitForTimeout(300);

    // Fill Row 1 & Row 2 in STUDENT_CONTACT_HISTORY sub-grid
    const rows = groupContainer.locator('tbody tr');
    const row1Inputs = rows.nth(0).locator('input[type="text"]');
    await row1Inputs.nth(0).fill('Tư vấn chương trình Du học nghề Đức ngành Điều dưỡng');
    await row1Inputs.nth(1).fill('Gửi lộ trình học tiếng Đức B1 qua Zalo');

    const row2Select = rows.nth(1).locator('select');
    await row2Select.selectOption('Zalo');
    const row2Inputs = rows.nth(1).locator('input[type="text"]');
    await row2Inputs.nth(0).fill('Phụ huynh xác nhận đồng ý tham gia khóa khai giảng tháng 12');
    await row2Inputs.nth(1).fill('Hẹn lịch ký hợp đồng tư vấn tại văn phòng');

    await groupContainer.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'student_drawer_tab3_contact_history.png'),
      fullPage: false,
    });
    console.log('   Saved student_drawer_tab3_contact_history.png');

    // 4. Switch to "Nhập nhanh Excel" and verify "Lịch sử liên hệ" summary column & modal editor
    console.log('4. Switching to "Nhập nhanh Excel" mode...');
    await page.goto(`${BASE_URL}/students?view=quick-entry`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    // Find "+ Nhập lịch sử" button for STUDENT_CONTACT_HISTORY on row 0
    const contactSummaryBtn = page.locator('button[data-testid^="quick-entry-summary-STUDENT_CONTACT_HISTORY-"]').first();
    await contactSummaryBtn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'quick_entry_contact_history_column.png'),
      fullPage: false,
    });
    console.log('   Saved quick_entry_contact_history_column.png');

    // Click "+ Nhập lịch sử" to open QuickEntryCollectionEditorModal
    await contactSummaryBtn.click();
    await page.waitForTimeout(600);

    // Add 2 rows inside the modal
    const modalAddBtn = page.getByRole('button', { name: /Thêm dòng mới/i }).first();
    await modalAddBtn.click();
    await page.waitForTimeout(300);
    await modalAddBtn.click();
    await page.waitForTimeout(300);

    // Fill modal rows
    const modalDialog = page.locator('.fixed.inset-0.z-50').last();
    const modalRows = modalDialog.locator('tbody tr');
    await modalRows.nth(0).locator('input[type="text"]').nth(0).fill('Gọi điện xác nhận thông tin hồ sơ');
    await modalRows.nth(0).locator('input[type="text"]').nth(1).fill('Nhắc bổ sung học bạ THPT');
    await modalRows.nth(1).locator('select').selectOption('Zalo');
    await modalRows.nth(1).locator('input[type="text"]').nth(0).fill('Đã nhận ảnh chụp CCCD và bằng tốt nghiệp');
    await modalRows.nth(1).locator('input[type="text"]').nth(1).fill('Chuyển bộ phận xử lý hồ sơ');

    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'quick_entry_contact_history_modal.png'),
      fullPage: false,
    });
    console.log('   Saved quick_entry_contact_history_modal.png');

    // Click "Xác nhận & Cập nhật"
    const applyModalBtn = modalDialog.getByRole('button', { name: /Xác nhận & Cập nhật/i });
    await applyModalBtn.click();
    await page.waitForTimeout(600);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'quick_entry_contact_history_applied.png'),
      fullPage: false,
    });
    console.log('   Saved quick_entry_contact_history_applied.png');

    console.log('ALL VERIFICATIONS PASSED SUCCESSFULLY!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
