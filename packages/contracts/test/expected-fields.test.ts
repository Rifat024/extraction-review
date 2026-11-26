import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXPECTED_FIELDS } from '../src';

describe('EXPECTED_FIELDS', () => {
  it('matches the fixture definition exactly', () => {
    const fixturePath = join(__dirname, '../../../fixtures/expected-fields.json');
    const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
    expect(EXPECTED_FIELDS).toEqual(fixture);
  });
});
