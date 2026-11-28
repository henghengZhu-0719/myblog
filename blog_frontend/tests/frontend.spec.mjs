import { test, expect } from '@playwright/test';

for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
  test('responsive login and navigation ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: '欢迎回来' })).toBeVisible();
    await expect(page.locator(width < 900 ? '.mobile-tabs' : '.desktop-sidebar')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    if (width < 900) {
      await page.getByRole('button', { name: '更多', exact: true }).click();
      await expect(page.getByRole('dialog', { name: '更多功能' })).toBeVisible();
      await page.getByRole('button', { name: '关闭弹窗' }).click();
      await expect(page.getByRole('dialog', { name: '更多功能' })).not.toBeVisible();
    }
  });
}
test('authenticated library, search and editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { localStorage.setItem('token','test-token'); localStorage.setItem('username','tester'); });
  await page.route('**/api/users/tester/articles*', route => route.fulfill({json:{articles:[{id:1,title:'Agent notes',content:'Markdown content',view_count:0}],total_page:1,total:1}}));
  await page.goto('/blog');
  await expect(page.getByRole('heading', {name:'Agent notes'})).toBeVisible();
  await page.getByRole('searchbox').fill('missing');
  await expect(page.getByText('未找到匹配文章')).toBeVisible();
  await page.getByRole('button',{name:'清空搜索'}).click();
  await page.getByRole('button',{name:'卡片',exact:true}).click();
  await expect(page.locator('.library-layout-grid')).toBeVisible();
  await page.goto('/publish');
  await page.getByRole('textbox',{name:'文章标题'}).fill('Draft');
  await page.getByRole('textbox',{name:'Markdown 正文'}).fill('hello');
  await page.getByRole('button',{name:'全屏编辑'}).click();
  await expect(page.locator('.editor-expanded')).toBeVisible();
  await page.getByRole('button',{name:'退出全屏'}).click();
  await page.getByRole('button',{name:'清空',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'清空草稿？'})).toBeVisible();
  await page.getByRole('button',{name:'取消'}).click();
  await expect(page.getByRole('textbox',{name:'Markdown 正文'})).toHaveValue('hello');
});
test('dark mode and PWA assets', async ({ page, request }) => {
  await page.emulateMedia({colorScheme:'dark'});
  await page.goto('/login');
  await expect(page.locator('body')).toHaveCSS('background-color','rgb(21, 23, 26)');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  for (const icon of [...manifest.icons,{src:'/icons/apple-touch-icon.png'}]) {
    const response = await request.get(icon.src);
    expect(response.ok()).toBeTruthy();
    expect((await response.body()).subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
  }
  const worker = await (await request.get('/sw.js')).text();
  expect(worker).toMatch(/myblog-static-[a-f0-9]{16}/);
  expect(worker).not.toContain('__BUILD_VERSION__');
});
