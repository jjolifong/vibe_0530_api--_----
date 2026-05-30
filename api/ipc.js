const { GoogleGenerativeAI } = require('@google/generative-ai');
const { loadEnv, getGeminiApiKey } = require('../lib/env');

loadEnv();

const PROMPT_TEMPLATE =
  '아래 기술 설명을 기반으로 관련 IPC/CPC 코드를 5~10개 추천하고, code, name, why, keywords 필드의 JSON 배열로만 반환해줘. 기술= {{USER_TEXT}}';

const REQUIRED_FIELDS = ['code', 'name', 'why', 'keywords'];

function buildPrompt(userText) {
  return PROMPT_TEMPLATE.replace('{{USER_TEXT}}', userText.trim());
}

function extractJsonArray(text) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('[');
    const end = candidate.lastIndexOf(']');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('JSON 파싱 실패');
  }
}

function validateResults(data) {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('결과가 비어 있습니다');
  }

  return data.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`항목 ${index + 1} 형식 오류`);
    }

    for (const field of REQUIRED_FIELDS) {
      if (!(field in item) || item[field] == null || String(item[field]).trim() === '') {
        throw new Error(`항목 ${index + 1}에 ${field} 필드가 없습니다`);
      }
    }

    return {
      code: String(item.code).trim(),
      name: String(item.name).trim(),
      why: String(item.why).trim(),
      keywords: Array.isArray(item.keywords)
        ? item.keywords.map((k) => String(k).trim()).filter(Boolean).join(', ')
        : String(item.keywords).trim(),
    };
  });
}

async function callGemini(userText) {
  const apiKey = getGeminiApiKey();

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: 'gemini-1.5-flash',
    systemInstruction:
      '당신은 특허 분류(IPC/CPC) 전문가입니다. 반드시 JSON 배열만 출력하세요. 다른 설명은 포함하지 마세요.',
    generationConfig: { temperature: 0.3 },
  });

  const result = await model.generateContent(buildPrompt(userText));
  const response = result.response;
  const content = response.text();

  if (!content) {
    throw new Error('Gemini 응답이 비어 있습니다');
  }

  const parsed = extractJsonArray(content);
  const results = validateResults(parsed);

  const meta = response.usageMetadata;
  const usage = meta
    ? {
        prompt_tokens: meta.promptTokenCount ?? 0,
        completion_tokens: meta.candidatesTokenCount ?? 0,
        total_tokens: meta.totalTokenCount ?? 0,
      }
    : null;

  return { results, usage };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST만 허용됩니다' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: '요청 본문 JSON 형식 오류' });
    }
  }

  const text = body?.text?.trim();
  if (!text) {
    return res.status(400).json({
      error: '기술 설명을 입력해 주세요',
      guide: '더 구체적으로 묘사하세요. 예: "리튬이온 배터리 열관리", "모듈형 ESS 냉각"',
    });
  }

  const maxAttempts = 3;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const { results, usage } = await callGemini(text);

      if (usage) {
        res.setHeader('X-Token-Prompt', String(usage.prompt_tokens ?? 0));
        res.setHeader('X-Token-Completion', String(usage.completion_tokens ?? 0));
        res.setHeader('X-Token-Total', String(usage.total_tokens ?? 0));
      }
      res.setHeader('X-Retry-Attempt', String(attempt));

      return res.status(200).json({ results, usage, attempt });
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
      }
    }
  }

  return res.status(502).json({
    error: lastError?.message || 'IPC/CPC 코드 생성에 실패했습니다',
    guide: '더 구체적으로 묘사하세요. 예: "리튬이온 배터리 열관리", "모듈형 ESS 냉각"',
    retriesExhausted: true,
  });
};
