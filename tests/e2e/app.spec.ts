import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          throw new DOMException('Permission denied by test', 'NotAllowedError')
        },
      },
    })
  })
})

test('renders the mobile scanner shell and camera denied state', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Page Scanner Web' })).toBeVisible()
  await expect(page.getByText('Everything is processed locally on your device. Nothing is uploaded.')).toBeVisible()
  await expect(page.getByText('Permission denied by test')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Capture' })).toBeDisabled()
})

test('navigates to gallery and export local data controls', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Gallery' }).click()

  await expect(page.getByText('No pages saved yet.')).toBeVisible()

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Export' }).click()

  await expect(page.getByRole('heading', { name: 'Export PDF' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download PDF' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Delete all local data' })).toBeVisible()
})
