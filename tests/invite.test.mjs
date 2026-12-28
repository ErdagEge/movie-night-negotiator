import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractInviteCode } from '../src/lib/invite.ts';

test('invite codes come from the short link path even when the preview hostname contains hex', () => {
  for (const value of [' A012B345 ', '/j/a012b345', 'https://preview-1234abcd.vercel.app/j/A012B345/?q=deadbeef']) {
    assert.equal(extractInviteCode(value), 'a012b345');
  }
  for (const value of ['https://1234abcd.example.com/', '/l/1234abcd-1234', 'javascript:/j/1234abcd', '123456789']) {
    assert.equal(extractInviteCode(value), null);
  }
});
