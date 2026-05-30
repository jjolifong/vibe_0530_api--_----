/**
 * Notion API 연동 (선택 사항)
 *
 * 환경변수:
 *   NOTION_API_KEY  - Notion Integration Token
 *   NOTION_DATABASE_ID - 대상 데이터베이스 ID
 *
 * 데이터베이스 속성(사전 생성 필요):
 *   Code (title), Name (rich_text), Why (rich_text), Keywords (rich_text)
 */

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

  const notionKey = process.env.NOTION_API_KEY;
  const databaseId = process.env.NOTION_DATABASE_ID;

  if (!notionKey || !databaseId) {
    return res.status(503).json({
      error: 'Notion 연동이 설정되지 않았습니다',
      hint: 'NOTION_API_KEY, NOTION_DATABASE_ID 환경변수를 설정하세요',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: '요청 본문 JSON 형식 오류' });
    }
  }

  const items = body?.items;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: '저장할 항목(items)이 없습니다' });
  }

  const results = [];

  for (const item of items) {
    const response = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${notionKey}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2022-06-28',
      },
      body: JSON.stringify({
        parent: { database_id: databaseId },
        properties: {
          Code: {
            title: [{ text: { content: String(item.code || '').slice(0, 2000) } }],
          },
          Name: {
            rich_text: [{ text: { content: String(item.name || '').slice(0, 2000) } }],
          },
          Why: {
            rich_text: [{ text: { content: String(item.why || '').slice(0, 2000) } }],
          },
          Keywords: {
            rich_text: [{ text: { content: String(item.keywords || '').slice(0, 2000) } }],
          },
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({
        error: `Notion 저장 실패: ${errText}`,
        saved: results.length,
      });
    }

    const page = await response.json();
    results.push(page.id);
  }

  return res.status(200).json({ saved: results.length, pageIds: results });
};
