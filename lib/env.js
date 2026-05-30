const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PLACEHOLDER_KEYS = new Set(['발급받은키값', 'your-gemini-api-key-here']);

function readEnvText(envPath) {
  const buf = fs.readFileSync(envPath);

  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.slice(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.alloc(buf.length - 2);
    for (let i = 2; i < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }

  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return text;
}

function sanitizeEnvValue(value) {
  return String(value)
    .replace(/^\uFEFF/, '')
    .replace(/^['"]|['"]$/g, '')
    .trim()
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
}

function isAsciiPrintable(value) {
  return /^[\x21-\x7E]+$/.test(value);
}

function loadEnv(options = {}) {
  const envPath = options.envPath || path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return false;

  const text = readEnvText(envPath);
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eq = line.indexOf('=');
    if (eq === -1) continue;

    const key = sanitizeEnvValue(line.slice(0, eq));
    const val = sanitizeEnvValue(line.slice(eq + 1));
    if (!key) continue;

    if (!process.env[key]) {
      process.env[key] = val;
    }
  }

  return true;
}

function getGeminiApiKey() {
  const raw = process.env.GEMINI_API_KEY;
  if (!raw) {
    throw new Error('GEMINI_API_KEY 환경변수가 설정되지 않았습니다');
  }

  const apiKey = sanitizeEnvValue(raw);
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY 환경변수가 비어 있습니다');
  }

  if (!isAsciiPrintable(apiKey)) {
    throw new Error(
      'GEMINI_API_KEY에 ASCII가 아닌 문자가 포함되어 있습니다. .env 파일을 UTF-8로 저장하고 Google AI Studio에서 발급받은 영문/숫자 키를 입력하세요.'
    );
  }

  if (PLACEHOLDER_KEYS.has(apiKey)) {
    throw new Error(
      'GEMINI_API_KEY가 플레이스홀더 값입니다. Google AI Studio에서 발급받은 실제 API Key로 교체하세요.'
    );
  }

  return apiKey;
}

function maskKey(key) {
  if (!key) return '(없음)';
  if (key.length <= 8) return '*'.repeat(key.length);
  return `${key.slice(0, 4)}${'*'.repeat(Math.min(key.length - 8, 20))}${key.slice(-4)}`;
}

module.exports = {
  loadEnv,
  getGeminiApiKey,
  sanitizeEnvValue,
  maskKey,
};
