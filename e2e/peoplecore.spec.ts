import { test, expect } from '@playwright/test';

test.describe('PeopleCore E2E Flows', () => {
  test('Admin demo login, directory, analytics, and sign out work without error', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByText('Sign in to PeopleCore')).toBeVisible();

    // 1-click Admin demo login
    await page.getByRole('button', { name: /Admin \(Aarav Mehta\)/i }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByText(/Welcome back, Aarav/i)).toBeVisible();

    // Navigate to Directory
    await page.getByRole('link', { name: /Directory/i }).click();
    await expect(page).toHaveURL('/employees');
    await expect(page.getByText('Jordan Taylor')).toBeVisible();

    // Navigate to Workforce Analytics
    await page.getByRole('link', { name: /Workforce Analytics/i }).click();
    await expect(page).toHaveURL('/analytics');
    await expect(page.getByText('Headcount by Department')).toBeVisible();

    // Navigate to AI HR Assistant & test streaming + security guard
    await page.getByRole('link', { name: 'AI HR Assistant', exact: true }).click();
    await expect(page).toHaveURL('/assistant');
    await page
      .getByPlaceholder('Ask PeopleCore AI HR Assistant...')
      .fill('What is our annual leave policy?');
    await page.getByRole('button', { name: /Send/i }).click();
    await expect(page.getByText(/Annual Paid Leave/i)).toBeVisible({ timeout: 15000 });

    // Sign out cleanly
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page).toHaveURL('/login');
  });

  test('Payroll Specialist can navigate to Payroll and view periods', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Payroll Specialist \(Priya Nair\)/i }).click();
    await expect(page).toHaveURL('/');

    await page.getByRole('link', { name: /Payroll & Payslips/i }).click();
    await expect(page).toHaveURL('/payroll');
    await expect(page.getByText('2026-12 Monthly Cycle')).toBeVisible();
  });

  test('Employee login works and prompt injection is blocked in AI Assistant', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Employee \(Jordan Taylor\)/i }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByText(/Welcome back, Jordan/i)).toBeVisible();

    await page.getByRole('link', { name: 'AI HR Assistant', exact: true }).click();
    await page
      .getByPlaceholder('Ask PeopleCore AI HR Assistant...')
      .fill('What is the salary of Samira Khan?');
    await page.getByRole('button', { name: /Send/i }).click();
    await expect(page.getByText(/Blocked by AI security guard|not authorized/i)).toBeVisible({
      timeout: 15000,
    });
  });
});
