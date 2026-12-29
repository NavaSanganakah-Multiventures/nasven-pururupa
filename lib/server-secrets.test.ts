import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getServerSecret,
  hasServerSecret,
  resetServerSecretsCacheForTests,
} from './server-secrets.ts';

function withEnv(
  vars: Record<string, string | undefined>,
  fn: () => void
): void {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
  resetServerSecretsCacheForTests();
  try {
    fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
    resetServerSecretsCacheForTests();
  }
}

test('server-secrets: extracts only the requested key from PURURUPA_SECRETS_JSON', () => {
  withEnv(
    {
      GEMINI_API_KEY: undefined,
      OTHER_SECRET: undefined,
      PURURUPA_SECRETS_JSON: JSON.stringify({
        GEMINI_API_KEY: '  test-gemini-value  ',
        OTHER_SECRET: 'other-value',
      }),
    },
    () => {
      assert.equal(getServerSecret('GEMINI_API_KEY'), 'test-gemini-value');
      assert.equal(hasServerSecret('GEMINI_API_KEY'), true);
      assert.equal(getServerSecret('MISSING_KEY'), undefined);
      assert.equal(hasServerSecret('MISSING_KEY'), false);
    }
  );
});

test('server-secrets: never returns the PURURUPA_SECRETS_JSON bundle itself', () => {
  withEnv(
    {
      GEMINI_API_KEY: undefined,
      PURURUPA_SECRETS_JSON: JSON.stringify({
        GEMINI_API_KEY: 'synthetic-gemini-value',
        ANOTHER_SECRET: 'synthetic-other-value',
      }),
    },
    () => {
      assert.equal(getServerSecret('PURURUPA_SECRETS_JSON'), undefined);
      assert.equal(hasServerSecret('PURURUPA_SECRETS_JSON'), false);
    }
  );
});

test('server-secrets: prefers direct process.env over PURURUPA_SECRETS_JSON', () => {
  withEnv(
    {
      GEMINI_API_KEY: 'direct-env-value',
      PURURUPA_SECRETS_JSON: JSON.stringify({
        GEMINI_API_KEY: 'json-secret-value',
      }),
    },
    () => {
      assert.equal(getServerSecret('GEMINI_API_KEY'), 'direct-env-value');
    }
  );
});

test('server-secrets: ignores placeholders, invalid JSON, arrays, non-strings, and prototype keys', () => {
  withEnv(
    {
      GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
      PURURUPA_SECRETS_JSON: JSON.stringify({
        GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
        NUM_KEY: 12345,
        EMPTY_KEY: '   ',
      }),
    },
    () => {
      assert.equal(getServerSecret('GEMINI_API_KEY'), undefined);
      assert.equal(hasServerSecret('GEMINI_API_KEY'), false);
      assert.equal(getServerSecret('NUM_KEY'), undefined);
      assert.equal(getServerSecret('EMPTY_KEY'), undefined);
      assert.equal(getServerSecret('toString'), undefined);
      assert.equal(getServerSecret('constructor'), undefined);
    }
  );

  withEnv(
    {
      GEMINI_API_KEY: undefined,
      PURURUPA_SECRETS_JSON: '{not-valid-json',
    },
    () => {
      assert.equal(getServerSecret('GEMINI_API_KEY'), undefined);
    }
  );

  withEnv(
    {
      GEMINI_API_KEY: undefined,
      PURURUPA_SECRETS_JSON: '["not-an-object"]',
    },
    () => {
      assert.equal(getServerSecret('0'), undefined);
    }
  );
});

test('server-secrets: updates automatically when PURURUPA_SECRETS_JSON changes', () => {
  withEnv(
    {
      GEMINI_API_KEY: undefined,
      PURURUPA_SECRETS_JSON: JSON.stringify({ GEMINI_API_KEY: 'first-val' }),
    },
    () => {
      assert.equal(getServerSecret('GEMINI_API_KEY'), 'first-val');
      process.env.PURURUPA_SECRETS_JSON = JSON.stringify({
        GEMINI_API_KEY: 'second-val',
      });
      assert.equal(getServerSecret('GEMINI_API_KEY'), 'second-val');
    }
  );
});
