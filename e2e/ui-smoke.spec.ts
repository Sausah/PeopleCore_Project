import { test, expect } from '@playwright/test';

test('Login page renders cleanly with all 5 demo roles and client-side Zod validation', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.goto('/login');
  await expect(page.getByText('Sign in to PeopleCore')).toBeVisible();
  await expect(page.getByRole('button', { name: /Admin \(Aarav Mehta\)/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /HR Officer \(Elena Rostova\)/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Manager \(Marcus Vance\)/i })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Payroll Specialist \(Priya Nair\)/i })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Employee \(Jordan Taylor\)/i })).toBeVisible();

  await page.getByLabel('Work Email').fill('invalid-email');
  await page.getByLabel('Password').fill('123');
  await page.getByRole('button', { name: /^Sign in$/i }).click();
  await expect(page.getByText(/Valid email is required/i)).toBeVisible();

  expect(consoleErrors).toEqual([]);
});
