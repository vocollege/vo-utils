const test = require('node:test');
const assert = require('node:assert/strict');
const { regexPatterns } = require('../dist/modules/VoHelpers');

test('password policy accepts Swedish letters without weakening complexity or length', () => {
  for (const value of ['Sommarängarna26!', 'Åbcdefghijk1!', 'ABCDEFGHIÅ1ö!', 'ÅÄÖåäö12345!', 'Abcdefghi1!x']) {
    assert.equal(regexPatterns.password.test(value), true);
  }
  for (const value of ['åäöabcdefgh1!', 'ÅÄÖABCDEFGH1!', 'ÅÄÖåäö1234!', 'ÅÄÖåäö123456', 'Abcdefghijk!', 'Abcdefghi1! x', 'Abcdefghi1!x\n']) {
    assert.equal(regexPatterns.password.test(value), false);
  }
});
