import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBlockedIpAddress,
  normalizeOpenAIChatEndpoint,
  parseOpenAISSELine,
} from './openaiCompat.ts';

test('normalizeOpenAIChatEndpoint normalizes standard and custom OpenAI-compatible base URLs', () => {
  assert.equal(
    normalizeOpenAIChatEndpoint('https://api.openai.com/v1'),
    'https://api.openai.com/v1/chat/completions'
  );
  assert.equal(
    normalizeOpenAIChatEndpoint('https://api.deepseek.com/v1/'),
    'https://api.deepseek.com/v1/chat/completions'
  );
  assert.equal(
    normalizeOpenAIChatEndpoint('https://dashscope.aliyuncs.com/compatible-mode/v1'),
    'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
  );
  assert.equal(
    normalizeOpenAIChatEndpoint('https://api.example.com/v1/chat/completions'),
    'https://api.example.com/v1/chat/completions'
  );
  assert.equal(
    normalizeOpenAIChatEndpoint('https://api.example.com/v1/chat/completions/'),
    'https://api.example.com/v1/chat/completions'
  );
});

test('normalizeOpenAIChatEndpoint blocks loopback, private, metadata, credentialed, and non-HTTP URLs', () => {
  const blockedUrls = [
    'http://127.0.0.1:8080/v1',
    'http://localhost:11434/v1',
    'http://sub.localhost/v1',
    'http://169.254.169.254/latest/meta-data',
    'http://metadata.google.internal/computeMetadata/v1',
    'http://10.0.0.8/v1',
    'http://172.16.5.2/v1',
    'http://192.168.1.100/v1',
    'http://[::1]:8000/v1',
    'http://[::ffff:127.0.0.1]/v1',
    'file:///etc/passwd',
    'ftp://api.openai.com/v1',
    'https://user:pass@api.openai.com/v1',
  ];

  for (const bad of blockedUrls) {
    assert.throws(
      () => normalizeOpenAIChatEndpoint(bad),
      `Expected blocked URL to throw: ${bad}`
    );
  }
});

test('isBlockedIpAddress distinguishes public vs private/loopback IPv4 and IPv6 addresses', () => {
  assert.equal(isBlockedIpAddress('127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('10.1.2.3'), true);
  assert.equal(isBlockedIpAddress('172.20.0.1'), true);
  assert.equal(isBlockedIpAddress('192.168.0.1'), true);
  assert.equal(isBlockedIpAddress('169.254.169.254'), true);
  assert.equal(isBlockedIpAddress('::1'), true);
  assert.equal(isBlockedIpAddress('fe80::1'), true);
  assert.equal(isBlockedIpAddress('fc00::1'), true);
  assert.equal(isBlockedIpAddress('::ffff:192.168.1.1'), true);
  assert.equal(isBlockedIpAddress('::ffff:7f00:1'), true);

  assert.equal(isBlockedIpAddress('8.8.8.8'), false);
  assert.equal(isBlockedIpAddress('104.18.7.192'), false);
  assert.equal(isBlockedIpAddress('2606:4700:4700::1111'), false);
});

test('parseOpenAISSELine extracts streaming deltas and handles DONE/errors safely', () => {
  assert.deepEqual(
    parseOpenAISSELine('data: {"choices":[{"delta":{"content":"一种专利系统"}}]}'),
    { content: '一种专利系统' }
  );
  assert.deepEqual(parseOpenAISSELine('data: [DONE]'), { done: true });
  assert.deepEqual(parseOpenAISSELine(': keep-alive'), {});
  assert.deepEqual(parseOpenAISSELine('data: {"choices":[{"delta":{}}]}'), {});
  assert.deepEqual(parseOpenAISSELine('data: {malformed json'), {});
  assert.throws(
    () => parseOpenAISSELine('data: {"error":{"message":"rate limit exceeded"}}'),
    /rate limit exceeded/
  );
});
