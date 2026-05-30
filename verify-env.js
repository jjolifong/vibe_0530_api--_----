const { loadEnv, getGeminiApiKey, maskKey } = require('./lib/env');

delete process.env.GEMINI_API_KEY;
const loaded = loadEnv();

try {
  const key = getGeminiApiKey();
  console.log('--- 환경변수 로드 검증 ---');
  console.log('.env 파일 존재:', loaded ? '예' : '아니오');
  console.log('GEMINI_API_KEY 로드:', '성공');
  console.log('GEMINI_API_KEY 값(마스킹):', maskKey(key));
  console.log('키 길이:', key.length);
  console.log('ASCII 검증:', /^[\x21-\x7E]+$/.test(key) ? '통과' : '실패');
  console.log('상태: 사용 가능');
} catch (error) {
  console.log('--- 환경변수 로드 검증 ---');
  console.log('.env 파일 존재:', loaded ? '예' : '아니오');
  console.error('오류:', error.message);
  process.exit(1);
}
