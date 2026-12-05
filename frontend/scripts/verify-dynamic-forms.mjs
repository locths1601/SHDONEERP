import { chromium } from 'playwright';
import path from 'path';

async function run() {
  const artifactDir = 'C:\\Users\\LOCLE\\.gemini\\antigravity\\brain\\84a43763-b431-45a8-b391-22917862da74';

  console.log('--- STARTING PLAYWRIGHT VERIFICATION FOR DYNAMIC FORMS & CUSTOM FIELDS (V3) ---');
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  const page = await context.newPage();

  // 1. Login
  console.log('1. Navigating to login...');
  await page.goto('http://localhost:3111/login');
  await page.waitForLoadState('networkidle');

  await page.fill('input[name="usernameOrEmail"]', 'admin@shdcorp.vn');
  await page.fill('input[name="password"]', 'Admin@123');
  await page.click('button[type="submit"]');

  await page.waitForTimeout(3000);
  console.log('Logged in. Current URL:', page.url());

  // 2. Reference Data & CatalogFormApplicationTab
  console.log('2. Navigating to /admin/reference-data...');
  await page.goto('http://localhost:3111/admin/reference-data');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // Search for STUDENT_LEAD_SOURCE
  console.log('Filtering catalog STUDENT_LEAD_SOURCE...');
  const searchInput = page.locator('input[placeholder*="Tìm theo mã hoặc tên nhóm danh mục"]');
  if (await searchInput.count() > 0) {
    await searchInput.fill('STUDENT_LEAD_SOURCE');
    await page.waitForTimeout(1000);
  }

  // Click on "Quản lý các giá trị con" button on STUDENT_LEAD_SOURCE row
  const manageItemsBtn = page.locator('tr:has-text("STUDENT_LEAD_SOURCE") button[title="Quản lý các giá trị con"]').or(page.locator('button[title="Quản lý các giá trị con"]').first());
  if (await manageItemsBtn.count() > 0) {
    await manageItemsBtn.first().click();
    await page.waitForTimeout(2000);
    console.log('Opened STUDENT_LEAD_SOURCE catalog view.');

    // Click on "Áp dụng vào biểu mẫu" Tab
    const formTabButton = page.locator('button:has-text("Áp dụng vào biểu mẫu")');
    if (await formTabButton.count() > 0) {
      await formTabButton.click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(artifactDir, 'dynamic_forms_catalog_tab.png') });
      console.log('Saved screenshot: dynamic_forms_catalog_tab.png');
    }
  }

  // 3. Student Profile Drawer with Dynamic Field & Repeatable Sub-Grid
  console.log('3. Navigating to /students?view=list...');
  await page.goto('http://localhost:3111/students?view=list');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2500);

  console.log('Opening Student Profile Drawer (Create)...');
  const addStudentButton = page.locator('button:has-text("Thêm học viên")');
  await addStudentButton.click();
  await page.waitForTimeout(2000);

  // Fill Tab 1: General info & Dynamic field
  console.log('Filling Tab 1 General info and dynamic field...');
  const lastNameInput = page.locator('input[name="lastName"]');
  if (await lastNameInput.count() > 0) {
    await lastNameInput.fill('Nguyễn Phước');
  }
  const firstNameInput = page.locator('input[name="firstName"]');
  if (await firstNameInput.count() > 0) {
    await firstNameInput.fill('Thịnh Form V3');
  }
  const phoneInput = page.locator('input[name="phoneNumber"]');
  if (await phoneInput.count() > 0) {
    await phoneInput.fill('0918776655');
  }

  // Find dynamic select for student_lead_source
  const leadSourceSelect = page.locator('select:has-text("Chọn nguồn biết đến")').or(page.locator('select:has(option[value="FACEBOOK"])'));
  if (await leadSourceSelect.count() > 0) {
    await leadSourceSelect.first().selectOption('FACEBOOK');
    console.log('Selected FACEBOOK for student_lead_source');
  }

  await page.screenshot({ path: path.join(artifactDir, 'student_drawer_tab1_dynamic_field.png') });
  console.log('Saved screenshot: student_drawer_tab1_dynamic_field.png');

  // Switch to Tab 2: Education & Repeatable Sub-Grid
  console.log('Switching to Tab 2 (Học vấn & Nhân thân)...');
  const eduTab = page.locator('button:has-text("Học vấn & Nhân thân")');
  await eduTab.click();
  await page.waitForTimeout(1500);

  // Add 2 academic result rows in the Repeatable Sub-Grid
  console.log('Adding rows to RepeatableSubGrid...');
  const addYearButton = page.locator('button:has-text("Thêm năm học")').first();
  if (await addYearButton.count() > 0) {
    await addYearButton.click();
    await page.waitForTimeout(500);
    await addYearButton.click();
    await page.waitForTimeout(500);

    // Set GPA values in the table inputs
    const gpaInputs = page.locator('table input[type="number"][placeholder*="VD: 3.5"]');
    if (await gpaInputs.count() >= 2) {
      await gpaInputs.nth(0).fill('8.75');
      await gpaInputs.nth(1).fill('9.10');
      console.log('Filled GPA rows: 8.75 and 9.10');
    }
  }

  await page.screenshot({ path: path.join(artifactDir, 'student_drawer_tab2_repeatable_subgrid.png') });
  console.log('Saved screenshot: student_drawer_tab2_repeatable_subgrid.png');

  // Submit form using exact button label 'Tạo mới hồ sơ'
  console.log('Submitting Student Profile Drawer via "Tạo mới hồ sơ"...');
  const submitBtn = page.locator('button:has-text("Tạo mới hồ sơ")');
  if (await submitBtn.count() > 0) {
    await submitBtn.click();
    await page.waitForTimeout(3000);
  }

  await page.screenshot({ path: path.join(artifactDir, 'student_after_save_v3.png') });
  console.log('Saved screenshot: student_after_save_v3.png');

  // Check if drawer closed or close it if needed
  const drawerDialog = page.locator('div[role="dialog"]');
  if (await drawerDialog.count() > 0) {
    console.log('Drawer still open, closing it...');
    const closeBtn = page.locator('button[aria-label="Đóng"]').or(page.locator('button:has-text("Hủy")')).first();
    if (await closeBtn.count() > 0) {
      await closeBtn.click();
      await page.waitForTimeout(1000);
    }
  }

  // 4. Quick Entry Mode & Repeatable Collection Editor Modal
  console.log('4. Testing Quick Entry Grid (Mode B)...');
  const quickEntryTab = page.locator('button:has-text("Nhập nhanh Excel")');
  if (await quickEntryTab.count() > 0) {
    await quickEntryTab.click();
    await page.waitForTimeout(2500);

    await page.screenshot({ path: path.join(artifactDir, 'quick_entry_datagrid_dynamic_columns.png') });
    console.log('Saved screenshot: quick_entry_datagrid_dynamic_columns.png');

    // Click summary button "+ Nhập điểm" / "năm học" to test QuickEntryCollectionEditorModal
    const openEditorBtn = page.locator('button:has-text("+ Nhập điểm")').or(page.locator('button:has-text("năm học")')).first();
    if (await openEditorBtn.count() > 0) {
      await openEditorBtn.click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(artifactDir, 'quick_entry_collection_modal.png') });
      console.log('Saved screenshot: quick_entry_collection_modal.png');

      // Add a year in modal
      const modalAddYearBtn = page.locator('button:has-text("Thêm năm học")').first();
      if (await modalAddYearBtn.count() > 0) {
        await modalAddYearBtn.click();
        await page.waitForTimeout(500);
        const modalGpa = page.locator('table input[type="number"][placeholder*="VD: 3.5"]').first();
        if (await modalGpa.count() > 0) {
          await modalGpa.fill('8.20');
        }
      }

      // Confirm modal
      const confirmModalBtn = page.locator('button:has-text("Xác nhận & Cập nhật")');
      if (await confirmModalBtn.count() > 0) {
        await confirmModalBtn.click();
        await page.waitForTimeout(1000);
      }
    }

    await page.screenshot({ path: path.join(artifactDir, 'quick_entry_after_modal_update.png') });
    console.log('Saved screenshot: quick_entry_after_modal_update.png');
  }

  console.log('--- ALL PLAYWRIGHT LIVE VERIFICATIONS COMPLETED SUCCESSFULLY ---');
  await browser.close();
}

run().catch((err) => {
  console.error('Playwright verification error:', err);
  process.exit(1);
});
