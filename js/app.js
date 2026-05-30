const EXAMPLE_QUERIES = [
  '리튬이온 배터리 열관리',
  '모듈형 ESS 냉각',
  '반도체 웨이퍼 표면 처리',
  '자율주행 차량 LiDAR 센서 융합',
  '의료용 웨어러블 심박 모니터링',
];

const MAX_CLIENT_RETRIES = 2;
const API_ENDPOINT = '/api/ipc';
const NOTION_ENDPOINT = '/api/notion';

let currentResults = [];
let lastQueryText = '';

const $ = (id) => document.getElementById(id);

const techInput = $('techInput');
const searchBtn = $('searchBtn');
const regenerateBtn = $('regenerateBtn');
const btnSpinner = $('btnSpinner');
const statusBar = $('statusBar');
const statusMessage = $('statusMessage');
const tokenUsage = $('tokenUsage');
const guideBox = $('guideBox');
const guideText = $('guideText');
const resultsPanel = $('resultsPanel');
const resultsBody = $('resultsBody');
const resultsCount = $('resultsCount');
const csvBtn = $('csvBtn');
const copyBtn = $('copyBtn');
const notionBtn = $('notionBtn');
const exampleChips = $('exampleChips');
const toast = $('toast');

function initExamples() {
  EXAMPLE_QUERIES.forEach((query) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = query;
    chip.addEventListener('click', () => {
      techInput.value = query;
      techInput.focus();
    });
    exampleChips.appendChild(chip);
  });
}

function setLoading(isLoading) {
  searchBtn.disabled = isLoading;
  regenerateBtn.disabled = isLoading || !lastQueryText;
  btnSpinner.classList.toggle('hidden', !isLoading);
  searchBtn.querySelector('.btn__text').textContent = isLoading ? '탐색 중…' : 'IPC/CPC 탐색';

  if (isLoading) {
    statusBar.classList.remove('hidden', 'status-bar--error', 'status-bar--success');
    statusBar.classList.add('status-bar--loading');
    statusMessage.textContent = 'Gemini가 IPC/CPC 코드를 분석하고 있습니다…';
  } else {
    statusBar.classList.remove('status-bar--loading');
  }
}

function showStatus(message, type = 'success', tokens = null) {
  statusBar.classList.remove('hidden', 'status-bar--loading', 'status-bar--error', 'status-bar--success');
  statusBar.classList.add(`status-bar--${type}`);
  statusMessage.textContent = message;

  if (tokens) {
    tokenUsage.textContent = `토큰: ${tokens.total} (입력 ${tokens.prompt} / 출력 ${tokens.completion})`;
  } else {
    tokenUsage.textContent = '';
  }
}

function showGuide(message) {
  guideBox.classList.remove('hidden');
  guideText.textContent = message;
}

function hideGuide() {
  guideBox.classList.add('hidden');
}

function showToast(message, type = 'success') {
  toast.textContent = message;
  toast.className = `toast toast--${type}`;
  setTimeout(() => toast.classList.add('hidden'), 2800);
}

function parseTokenHeaders(response) {
  const prompt = Number(response.headers.get('X-Token-Prompt') || 0);
  const completion = Number(response.headers.get('X-Token-Completion') || 0);
  const total = Number(response.headers.get('X-Token-Total') || 0);
  if (!total) return null;
  return { prompt, completion, total };
}

async function fetchIpc(text, attempt = 0) {
  const response = await fetch(API_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  const data = await response.json().catch(() => ({}));
  const tokens = parseTokenHeaders(response);

  if (!response.ok) {
    const err = new Error(data.error || `요청 실패 (${response.status})`);
    err.guide = data.guide;
    err.tokens = tokens;
    throw err;
  }

  if (!Array.isArray(data.results) || data.results.length === 0) {
    const err = new Error('결과가 비어 있습니다');
    err.guide = '더 구체적으로 묘사하세요. 예: "리튬이온 배터리 열관리", "모듈형 ESS 냉각"';
    err.tokens = tokens;
    throw err;
  }

  return { results: data.results, tokens, attempt: data.attempt || 1 };
}

async function searchWithRetry(text) {
  let lastError = null;

  for (let i = 0; i <= MAX_CLIENT_RETRIES; i += 1) {
    try {
      if (i > 0) {
        showStatus(`응답 오류 — 재시도 ${i}/${MAX_CLIENT_RETRIES}…`, 'loading');
        await new Promise((r) => setTimeout(r, 600 * i));
      }
      return await fetchIpc(text, i);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

function renderTable(results) {
  resultsBody.innerHTML = '';
  results.forEach((row) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(row.code)}</td>
      <td>${escapeHtml(row.name)}</td>
      <td>${escapeHtml(row.why)}</td>
      <td>${escapeHtml(row.keywords)}</td>
    `;
    resultsBody.appendChild(tr);
  });

  resultsCount.textContent = `${results.length}건`;
  resultsPanel.classList.remove('hidden');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toCsv(results) {
  const header = ['code', 'name', 'why', 'keywords'];
  const rows = results.map((r) =>
    header.map((key) => `"${String(r[key]).replace(/"/g, '""')}"`).join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

function toMarkdownTable(results) {
  const header = '| 코드 | 명칭 | 추천 이유 | 관련 키워드 |';
  const sep = '| --- | --- | --- | --- |';
  const rows = results.map(
    (r) => `| ${r.code} | ${r.name} | ${r.why} | ${r.keywords} |`
  );
  return [header, sep, ...rows].join('\n');
}

function downloadCsv() {
  if (!currentResults.length) return;
  const blob = new Blob(['\uFEFF' + toCsv(currentResults)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ipc_result.csv';
  a.click();
  URL.revokeObjectURL(url);
  showToast('CSV 파일을 다운로드했습니다');
}

async function copyMarkdown() {
  if (!currentResults.length) return;
  try {
    await navigator.clipboard.writeText(toMarkdownTable(currentResults));
    showToast('마크다운 표가 클립보드에 복사되었습니다');
  } catch {
    showToast('클립보드 복사에 실패했습니다', 'error');
  }
}

async function saveToNotion() {
  if (!currentResults.length) return;

  notionBtn.disabled = true;
  notionBtn.textContent = '저장 중…';

  try {
    const response = await fetch(NOTION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: currentResults }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || data.hint || 'Notion 저장 실패');
    }

    showToast(`${data.saved}건을 Notion에 저장했습니다`);
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    notionBtn.disabled = false;
    notionBtn.textContent = 'Notion에 저장';
  }
}

async function runSearch(text) {
  const trimmed = text.trim();
  if (!trimmed) {
    showGuide('기술 설명을 입력해 주세요. 더 구체적으로 묘사할수록 정확도가 높아집니다.');
    techInput.focus();
    return;
  }

  hideGuide();
  lastQueryText = trimmed;
  regenerateBtn.disabled = true;
  setLoading(true);

  try {
    const { results, tokens, attempt } = await searchWithRetry(trimmed);
    currentResults = results;
    renderTable(results);

    const retryNote = attempt > 1 ? ` (서버 재시도 ${attempt}회)` : '';
    showStatus(`IPC/CPC ${results.length}건을 추천했습니다${retryNote}`, 'success', tokens);
    regenerateBtn.disabled = false;
  } catch (error) {
    currentResults = [];
    resultsPanel.classList.add('hidden');
    showStatus(error.message, 'error', error.tokens || null);
    showGuide(
      error.guide ||
        '더 구체적으로 묘사하세요. 예: "리튬이온 배터리 열관리", "모듈형 ESS 냉각"'
    );
    regenerateBtn.disabled = !lastQueryText;
  } finally {
    setLoading(false);
  }
}

searchBtn.addEventListener('click', () => runSearch(techInput.value));
regenerateBtn.addEventListener('click', () => runSearch(lastQueryText));
csvBtn.addEventListener('click', downloadCsv);
copyBtn.addEventListener('click', copyMarkdown);
notionBtn.addEventListener('click', saveToNotion);

techInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    runSearch(techInput.value);
  }
});

initExamples();
