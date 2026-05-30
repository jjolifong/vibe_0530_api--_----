# IPC/CPC 특허 분류 자동 탐색

Google Gemini API(gemini-1.5-flash)를 활용해 기술 설명에 맞는 **IPC/CPC 특허 분류 코드**를 자동으로 추천하는 단일 페이지 웹앱입니다.

## 주요 기능

- 기술 키워드/설명 입력 → IPC/CPC 코드 5~10개 추천
- 결과 테이블: 코드, 명칭, 추천 이유, 관련 키워드
- **CSV 다운로드** (`ipc_result.csv`)
- **클립보드 복사** (마크다운 표 형식)
- **Notion 저장** (선택, 환경변수 설정 시)
- 로딩 스피너, 토큰 사용량 표시, 자동 재시도, 예시 질의 퀵스타트

## 기술 스택

| 구분 | 기술 |
|------|------|
| 프론트엔드 | HTML / CSS / JavaScript (Vanilla) |
| 백엔드 | Vercel Serverless Functions |
| LLM | Google Gemini 1.5 Flash (`@google/generative-ai`) |
| 배포 | Vercel |

## 프로젝트 구조

```
├── index.html          # 메인 UI
├── css/style.css       # 스타일
├── js/app.js           # API 호출, 재시도, 내보내기
├── api/
│   ├── ipc.js          # Gemini 프록시 (/api/ipc)
│   └── notion.js       # Notion 연동 (/api/notion, 선택)
├── lib/env.js          # .env 로드 및 API Key 검증
├── dev-server.js       # 로컬 개발 서버
├── verify-env.js       # 환경변수 검증 스크립트
├── vercel.json
├── package.json
├── .env.example        # 환경변수 템플릿
└── .gitignore
```

## 아키텍처

```
[브라우저]  ──POST /api/ipc──▶  [Vercel Serverless]  ──▶  [Google Gemini API]
                { text }              GEMINI_API_KEY           gemini-1.5-flash
                                      (환경변수, 클라이언트 비노출)
```

API Key는 클라이언트에 노출하지 않고, Vercel Serverless 프록시(`/api/ipc`)를 통해 서버 측에서만 사용합니다.

## 시작하기

### 사전 요구사항

- [Node.js](https://nodejs.org/) 18 이상
- [Google Gemini API Key](https://aistudio.google.com/apikey)
- [Vercel CLI](https://vercel.com/docs/cli) (로컬 개발용)

### 1. 환경변수 설정

```powershell
copy .env.example .env
```

`.env` 파일을 열어 `GEMINI_API_KEY`에 본인의 API Key를 입력합니다.

> **주의:** `.env` 파일은 `.gitignore`에 포함되어 있습니다. 절대 Git에 커밋하지 마세요.

### 2. 로컬 개발 서버 실행

```powershell
npm install
npm start
```

브라우저에서 [http://localhost:3000](http://localhost:3000) 으로 접속합니다.

> `index.html`을 파일로 직접 열면 `/api/ipc` 호출이 실패합니다. 반드시 `npm start`로 실행하세요.

### 3. Vercel 배포

1. 저장소를 GitHub 등에 푸시
2. [Vercel](https://vercel.com)에서 프로젝트 Import
3. **Settings → Environment Variables**에 `GEMINI_API_KEY` 추가
4. Deploy

## API 엔드포인트

### `POST /api/ipc`

기술 설명을 받아 IPC/CPC 코드를 추천합니다.

**요청**

```json
{
  "text": "리튬이온 배터리 팩의 열관리 및 냉각 채널 구조"
}
```

**응답**

```json
{
  "results": [
    {
      "code": "H01M 10/613",
      "name": "二次電池の温度制御",
      "why": "배터리 열관리와 직접 관련",
      "keywords": "배터리, 열관리, 냉각"
    }
  ],
  "usage": {
    "prompt_tokens": 120,
    "completion_tokens": 450,
    "total_tokens": 570
  },
  "attempt": 1
}
```

**응답 헤더 (토큰 사용량)**

| 헤더 | 설명 |
|------|------|
| `X-Token-Prompt` | 입력 토큰 |
| `X-Token-Completion` | 출력 토큰 |
| `X-Token-Total` | 총 토큰 |
| `X-Retry-Attempt` | 서버 측 시도 횟수 |

### `POST /api/notion` (선택)

추천 결과를 Notion 데이터베이스에 저장합니다. 아래 환경변수가 설정되어 있어야 합니다.

## 환경변수

| 변수 | 필수 | 설명 |
|------|------|------|
| `GEMINI_API_KEY` | ✅ | Google Gemini API Key |
| `NOTION_API_KEY` | ❌ | Notion Integration Token |
| `NOTION_DATABASE_ID` | ❌ | Notion 데이터베이스 ID |

### Notion 연동 설정 (선택)

1. [Notion Integrations](https://www.notion.so/my-integrations)에서 Integration 생성
2. 대상 데이터베이스에 Integration 연결
3. 데이터베이스 속성 생성:

   | 속성명 | 타입 |
   |--------|------|
   | Code | Title |
   | Name | Rich text |
   | Why | Rich text |
   | Keywords | Rich text |

4. Vercel(또는 `.env`)에 `NOTION_API_KEY`, `NOTION_DATABASE_ID` 설정

## 프롬프트 템플릿

고정 템플릿을 사용해 JSON 파싱 안정성을 확보합니다.

```
아래 기술 설명을 기반으로 관련 IPC/CPC 코드를 5~10개 추천하고,
code, name, why, keywords 필드의 JSON 배열로만 반환해줘.
기술= {{USER_TEXT}}
```

## 재시도 및 에러 처리

| 계층 | 동작 |
|------|------|
| 서버 (`api/ipc.js`) | JSON 파싱/스키마 검증 실패 시 최대 3회 재시도 |
| 클라이언트 (`js/app.js`) | API 오류 시 최대 2회 재시도 |
| UI | **재생성** 버튼, 입력 가이드, 예시 질의 칩 제공 |

## 사용 팁

- **Ctrl + Enter** 로 빠르게 탐색 실행
- 예시 질의 칩을 클릭해 입력창에 바로 채울 수 있습니다
- 구체적인 기술 설명일수록 추천 정확도가 높아집니다

## 라이선스

Private — 내부 사용 목적
