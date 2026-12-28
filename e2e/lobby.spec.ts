import { test, expect, type Page } from '@playwright/test';

async function add(page: Page, title: string) {
  await page.getByPlaceholder(/Movie title/).fill(title);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
}

test('two sessions share a vote, preserve offline edits and enforce roles', async ({ browser, page: host }) => {
  const url = process.env.TEST_APP_URL;
  if (!url) throw new Error('Set TEST_APP_URL to a disposable test instance.');
  const guest = await browser.newPage();
  try {
    await host.goto(url);
    const created = host.waitForResponse(r => r.url().endsWith('/api/lobbies'));
    await host.getByRole('button', { name: 'Create Lobby' }).click();
    const { lobbyId, code } = await (await created).json();
    await expect(host.getByRole('button', { name: 'Regenerate code' })).toBeVisible();
    await add(host, 'Solaris');
    await add(host, 'Arrival');
    const api = new URL('/api/lobbies/' + lobbyId, url).href;
    expect((await guest.request.get(api + '/members')).status()).toBe(401);
    await guest.goto(url);
    await guest.getByRole('textbox', { name: 'Invite code' }).fill(new URL('/j/' + code, url).href);
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(guest).toHaveURL(new URL('/l/' + lobbyId, url).href);
    const up = guest.getByRole('button', { name: 'Move Arrival up', exact: true });
    await expect(up).toBeEnabled();
    for (const action of ['finalize', 'code', 'rationale']) {
      const status = await guest.evaluate(async endpoint =>
        (await fetch(endpoint, { method: 'POST' })).status, api + '/' + action);
      expect(status).toBe(403);
    }
    await guest.context().setOffline(true);
    await up.click();
    await add(host, 'Moon');
    await guest.context().setOffline(false);
    await expect(guest.getByText('Moon', { exact: true })).toBeVisible();
    await expect(up).toBeDisabled();
    await Promise.all([host, guest].map(async page => {
      await page.getByRole('button', { name: 'Save ranking' }).click();
      await expect(page.getByText('Ranking saved', { exact: true })).toBeVisible();
    }));
    await expect(host.getByText(/Full ballots: 2 \/ 2/)).toBeVisible();
    await host.getByRole('button', { name: 'Finalize & Compute' }).click();
    await expect(guest.getByText('Scoring Details')).toBeVisible();
    await guest.reload();
    await expect(guest.getByText('Scoring Details')).toBeVisible();
    await expect(up).toBeDisabled();
    await expect(guest.getByRole('button', { name: 'Finalize & Compute' })).toBeDisabled();
  } finally {
    await guest.close();
  }
});
