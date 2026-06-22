# Workspace BatchFlow — Codex CLI Master Implementation Plan

> **Vai trò của tài liệu này:** Đây là nguồn yêu cầu và kế hoạch thực thi chính thức để Codex CLI xây dựng toàn bộ Chrome extension **Workspace BatchFlow**.
>
> **Nguyên tắc quan trọng:** Không cố xây toàn bộ sản phẩm trong một phiên Codex duy nhất. Codex phải làm theo từng phase, từng task nhỏ, có kiểm thử, cập nhật trạng thái và checkpoint vào Git trước khi chuyển tiếp.
>
> **Ngôn ngữ:** Tài liệu giải thích bằng tiếng Việt. Tên file, interface, type, code, commit và identifier dùng tiếng Anh.
>
> **Ngày lập kế hoạch:** 2026-06-22.

---

## 0. Cách sử dụng tài liệu

1. Đặt file này tại thư mục gốc của repository với tên:

   ```text
   WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md
   ```

2. Mở terminal tại repository và chạy Codex CLI.

3. Dùng prompt ở mục **“Prompt khởi động dành cho Codex CLI”** cuối tài liệu.

4. Codex chỉ được triển khai **một phase tại một thời điểm**.

5. Sau mỗi phase:
   - Chạy toàn bộ quality gate.
   - Cập nhật tài liệu trạng thái.
   - Tạo Git checkpoint.
   - Dừng tại phase gate và báo cáo ngắn gọn.
   - Phiên tiếp theo dùng **Prompt tiếp tục**.

6. Không dựa vào trí nhớ của phiên chat. Mọi quyết định quan trọng phải được ghi vào repository.

---

# PHẦN I — TẦM NHÌN SẢN PHẨM

## 1. Tên sản phẩm

**Workspace BatchFlow**

Tagline:

> Collect, translate, organize and export Google Workspace files from the tabs you already have open.

Tên có thể thay đổi ở giai đoạn branding, nhưng trong source code dùng namespace trung lập:

```text
workspace-batchflow
```

---

## 2. Vấn đề cần giải quyết

Người dùng thường mở nhiều Google Docs, Google Sheets và Google Slides cùng lúc. Các công việc sau hiện bị tách thành nhiều công cụ:

- Copy URL của các browser tab theo đúng thứ tự.
- Tạo danh sách có hoặc không có title.
- Nhận diện loại file Google Workspace.
- Đọc các sheet tab, document tab hoặc slide nằm bên trong từng file.
- Chọn một, nhiều hoặc tất cả phần bên trong file.
- Tạo bản sao trước khi xử lý.
- Dịch sang một hoặc nhiều ngôn ngữ.
- Giữ công thức, style, layout và cấu trúc.
- Tự điều chỉnh bố cục sau khi dịch.
- Convert hoặc export sang PDF, XLSX, DOCX, PPTX, CSV…
- Trả lại danh sách link của toàn bộ file kết quả.
- Theo dõi tiến độ, retry và chạy lại cấu hình cũ.

Workspace BatchFlow gom toàn bộ thành một workflow duy nhất.

---

## 3. Phân biệt hai loại “tab”

Toàn bộ UI, type và tài liệu phải phân biệt rõ:

### 3.1 Browser tab

Tab của Chrome đang mở URL, ví dụ:

```text
https://docs.google.com/spreadsheets/d/.../edit#gid=123
```

Tên trong code:

```ts
type BrowserTabRef = ...
```

### 3.2 Internal item

Phần nằm bên trong một file Workspace:

- Google Sheets: sheet tab.
- Google Docs: document tab và child tab.
- Google Slides: slide/page.
- Google Forms trong tương lai: section/question group.

Tên chung trong code:

```ts
type InternalItemRef = SheetRef | DocumentTabRef | SlideRef;
```

Không dùng từ `tab` một mình ở UI nếu có thể gây nhầm.

---

## 4. Định vị sản phẩm

Workspace BatchFlow không chỉ là:

- Tab URL copier.
- Translator.
- Google Sheets downloader.
- PDF converter.

Định vị đúng:

> **Bộ xử lý hàng loạt Google Workspace dựa trên các browser tab đang mở.**

Workflow chính:

```text
Scan browser tabs
→ Select Workspace files
→ Inspect internal structure
→ Select internal items
→ Choose actions
→ Duplicate safely
→ Translate / optimize layout / export
→ Review results
→ Copy all output links
```

---

## 5. Đối tượng người dùng

### Primary users

- Nhân viên văn phòng làm việc với nhiều file Google Workspace.
- Biên dịch viên.
- Nhóm vận hành đa ngôn ngữ.
- Product/Project Manager.
- QA, BA, Sales, Customer Success.
- Giáo viên và sinh viên.
- Agency xử lý tài liệu cho nhiều khách hàng.

### Team users

- Công ty có glossary riêng.
- Công ty yêu cầu không chỉnh sửa file gốc.
- Công ty cần audit log.
- Nhóm xuất báo cáo định kỳ.
- Nhóm cần xử lý nhiều ngôn ngữ.

---

## 6. Nguyên tắc sản phẩm

1. **Không sửa file gốc theo mặc định.**
2. **Người dùng luôn biết file nào và phần nào sắp được xử lý.**
3. **Quyền truy cập tối thiểu.**
4. **Không hứa giữ layout hoàn hảo 100%.**
5. **Cảnh báo rõ các phần không thể tự sửa.**
6. **Một file lỗi không làm cả batch thất bại.**
7. **Mọi job đều có thể resume hoặc retry.**
8. **Kết quả luôn có manifest và danh sách link.**
9. **Không lưu secret vào Git, log hoặc telemetry.**
10. **Mọi thay đổi phải kiểm thử và có thể review.**

---

## 7. Phạm vi chức năng hoàn chỉnh

### 7.1 Tab Collector

- Quét current window.
- Quét all windows.
- Quét tab group.
- Giữ đúng thứ tự window/group/tab index.
- Chọn từng browser tab.
- Chọn tất cả.
- Loại bỏ duplicate.
- Tùy chọn bỏ pinned tabs.
- Lọc Docs, Sheets, Slides, Forms, Drive, PDF hoặc custom domains.
- Hiển thị favicon, title, URL, file type.
- Copy:
  - URL only.
  - Title only.
  - Title + URL.
  - Markdown list.
  - Markdown table.
  - CSV.
  - JSON.
  - HTML.
  - Custom template.
- Lưu named session.
- Mở lại session.

### 7.2 Google Workspace File Resolver

- Parse file ID.
- Parse active `gid`.
- Parse document tab ID.
- Parse slide/page ID.
- Kiểm tra quyền.
- Lấy metadata.
- Lấy owner nếu scope cho phép.
- Lấy modified time.
- Nhận diện read-only/editable.
- Nhận diện Shared Drive.
- Nhận diện shortcut.

### 7.3 Internal Structure Explorer

#### Sheets

- Danh sách sheet.
- Sheet ID.
- Thứ tự.
- Hidden/visible.
- Grid size.
- Used range.
- Named ranges.
- Selected range.
- Một/nhiều/tất cả sheet.

#### Docs

- Document tabs.
- Child tabs.
- Heading tree.
- Paragraphs.
- Tables.
- Headers/footers.
- Footnotes/endnotes nếu API cho phép.
- Một/nhiều/tất cả document tabs.

#### Slides

- Slide thumbnails.
- Slide index.
- Slide ID.
- Notes.
- Chọn slide range.
- Một/nhiều/tất cả slide.

### 7.4 Safe Duplication

- Copy file trước khi dịch/chỉnh.
- Naming template.
- Chọn destination folder.
- Xử lý trùng tên.
- Không sửa sharing permission mặc định.
- Không xóa file nguồn.
- Có cleanup cho temporary files.

### 7.5 Translation

- Auto-detect source language.
- Một hoặc nhiều target languages.
- Selected range/item/file.
- Batch nhiều file.
- Glossary.
- Never-translate list.
- Placeholder protection.
- Formula protection.
- URL/email/code protection.
- Provider abstraction.
- Preview/diff.
- Retry từng segment.
- Provider fallback có kiểm soát.
- Estimate ký tự/token/cost.
- Cancellation.
- Translation quality warnings.

### 7.6 Layout Optimization

- Strict.
- Balanced.
- Fit content.

#### Sheets

- Preserve formulas.
- Preserve formatting.
- Preserve merged cells.
- Wrap text.
- Auto-resize row/column.
- Max column width.
- Detect clipped content.
- Preserve validation/filter/freeze/chart ở mức API hỗ trợ.

#### Docs

- Preserve headings.
- Preserve paragraph styles.
- Preserve lists.
- Preserve links.
- Preserve tables.
- RTL alignment.
- Không sửa ảnh.

#### Slides

- Preserve shape position.
- Detect overflow.
- Font shrink trong giới hạn.
- Text box expansion nếu an toàn.
- Line spacing adjustment.
- Warning cho slide không thể tự fit.

### 7.7 Export và Convert

#### Link list

- TXT.
- Markdown.
- CSV.
- JSON.
- HTML.
- XLSX.

#### Sheets

- Google Sheets copy.
- PDF.
- XLSX.
- CSV.
- TSV.
- ODS.
- Một sheet.
- Nhiều sheet.
- Tất cả sheet.
- Mỗi sheet thành file riêng.
- Nhiều sheet trong một file.
- ZIP.

#### Docs

- Google Docs copy.
- PDF.
- DOCX.
- TXT.
- HTML.
- EPUB nếu được Drive API hỗ trợ.

#### Slides

- Google Slides copy.
- PDF.
- PPTX.
- TXT.
- Hình ảnh theo slide nếu triển khai được ổn định.

### 7.8 Job Manager

- Queue.
- Progress.
- Pause.
- Cancel.
- Resume.
- Retry.
- Retry file lỗi.
- Retry segment lỗi.
- Partial success.
- Persistent state.
- History.
- Preset.
- Duplicate job.
- Cleanup.
- Result manifest.

### 7.9 Result Center

- Source file.
- Action.
- Output file.
- Output format.
- Status.
- Warning.
- Open file.
- Open folder.
- Copy output link.
- Copy all output links.
- Export manifest.
- Re-run.
- Delete temporary artifacts.
- Filter success/warning/error.

### 7.10 Privacy và Security

- Least-privilege permissions.
- Explicit consent.
- No content analytics.
- No secrets in logs.
- BYOK warnings.
- Revoke access.
- Data retention controls.
- Local-only mode cho link collection.
- Audit trail.
- Privacy policy.
- Clear provider disclosure.

---

## 8. Ngoài phạm vi MVP đầu tiên

Những phần sau có trong roadmap hoàn chỉnh nhưng không được làm trước core flow:

- Google Forms translation.
- OCR text trong hình.
- Dịch PDF scan.
- Video/subtitle translation.
- Team billing.
- Marketplace subscription.
- Automatic scheduling.
- Email delivery.
- Slack integration.
- Drive folder watch.
- Firefox/Safari production support.
- Mobile.
- Enterprise admin dashboard.

---

# PHẦN II — KIẾN TRÚC KỸ THUẬT

## 9. Stack chuẩn

Codex phải xác minh phiên bản stable hiện tại trước khi cài và ghi exact versions vào lockfile.

### Extension

- WXT.
- Manifest V3.
- React.
- TypeScript strict mode.
- pnpm.
- Tailwind CSS.
- shadcn/ui hoặc accessible headless primitives.
- Zustand cho UI/domain state nhỏ.
- Zod cho runtime validation.
- Native `fetch` cho API client.
- IndexedDB cho persistent jobs.
- `chrome.storage.local` cho settings không nhạy cảm.
- `chrome.storage.session` cho dữ liệu tạm thời nếu phù hợp.
- `chrome.identity` cho OAuth.
- `chrome.sidePanel` cho UI chính.
- `chrome.downloads` cho local export.
- `chrome.tabs`, `chrome.windows`, `chrome.tabGroups`.
- `chrome.runtime` messaging.

### Quality

- ESLint.
- Prettier.
- TypeScript `tsc --noEmit`.
- Vitest.
- React Testing Library.
- Playwright cho E2E extension.
- MSW hoặc fetch mock tương đương.
- Husky/lint-staged chỉ thêm sau khi base workflow ổn định.

### Optional backend

- Node.js + TypeScript.
- Fastify hoặc NestJS, chọn một và ghi ADR.
- PostgreSQL.
- Redis/queue hoặc Google Cloud Tasks.
- Google Cloud Run.
- Secret Manager.
- OpenTelemetry/Sentry với redaction.

Backend không bắt buộc cho Tab Collector và basic export. Backend được dùng khi cần:

- Bảo vệ translation provider keys.
- Billing.
- Team glossary.
- Long-running jobs.
- Webhook.
- Audit.
- Rate limiting.
- Centralized usage.

---

## 10. Lý do chọn WXT

- Hỗ trợ Manifest V3.
- Tổ chức entrypoints rõ ràng.
- Build extension thuận tiện.
- Có thể mở rộng đa trình duyệt.
- Giảm cấu hình thủ công.
- Không thay đổi bản chất Chrome APIs.

Không được phụ thuộc vào abstraction nếu nó che mất các lifecycle quan trọng của MV3.

---

## 11. Kiến trúc tổng thể

```text
Workspace BatchFlow
│
├── Side Panel UI
│   ├── Collector
│   ├── File Explorer
│   ├── Action Builder
│   ├── Review
│   ├── Progress
│   ├── Results
│   └── Settings
│
├── Background Service Worker
│   ├── Event handlers
│   ├── Job coordinator
│   ├── Auth coordinator
│   ├── API request routing
│   └── Alarm/recovery handlers
│
├── Persistence
│   ├── IndexedDB job store
│   ├── chrome.storage settings
│   └── migration layer
│
├── Chrome Adapters
│   ├── tabs
│   ├── windows
│   ├── tabGroups
│   ├── identity
│   ├── downloads
│   └── runtime messaging
│
├── Google Adapters
│   ├── Drive
│   ├── Sheets
│   ├── Docs
│   ├── Slides
│   └── Picker
│
├── Domain Services
│   ├── URL parser
│   ├── duplicate resolver
│   ├── structure resolver
│   ├── translation engine
│   ├── layout optimizer
│   ├── export engine
│   ├── job state machine
│   └── result manifest
│
└── Optional Backend
    ├── auth/session
    ├── provider proxy
    ├── queue
    ├── billing
    └── team data
```

---

## 12. Quy tắc Manifest V3 bắt buộc

Background service worker không được xem là process sống mãi.

### Không được

- Chỉ lưu job state trong biến memory.
- Dùng timer dài bằng `setTimeout` làm nguồn điều phối duy nhất.
- Giả định service worker luôn sống.
- Đăng ký event listener quá muộn hoặc chỉ sau async bootstrap.
- Dùng remotely hosted code.
- Để UI phụ thuộc vào một connection không thể phục hồi.

### Phải làm

- Persist state sau mỗi state transition.
- Event listener đăng ký ở top-level.
- Job có idempotency key.
- Resume từ persistent checkpoint.
- Request có timeout và AbortController.
- Retry có exponential backoff + jitter.
- Mỗi action có status rõ.
- UI có thể reload và rehydrate.
- Migration schema cho IndexedDB.
- Test service worker restart.

---

## 13. Cấu trúc repository mục tiêu

```text
workspace-batchflow/
├── AGENTS.md
├── PLANS.md
├── WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
├── PRIVACY.md
├── CHANGELOG.md
├── LICENSE
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── eslint.config.*
├── prettier.config.*
├── .editorconfig
├── .gitignore
├── .env.example
├── .node-version
├── .github/
│   ├── workflows/
│   ├── ISSUE_TEMPLATE/
│   └── pull_request_template.md
├── .codex/
│   └── config.toml
├── docs/
│   ├── PRODUCT_SPEC.md
│   ├── ARCHITECTURE.md
│   ├── TASKS.md
│   ├── EXECUTION_STATE.md
│   ├── DECISIONS.md
│   ├── SESSION_LOG.md
│   ├── RISKS.md
│   ├── TEST_MATRIX.md
│   ├── API_SCOPES.md
│   ├── DATA_HANDLING.md
│   ├── RELEASE_CHECKLIST.md
│   └── adr/
├── apps/
│   ├── extension/
│   │   ├── entrypoints/
│   │   │   ├── background.ts
│   │   │   ├── sidepanel/
│   │   │   ├── options/
│   │   │   └── content/
│   │   ├── components/
│   │   ├── features/
│   │   ├── domain/
│   │   ├── infrastructure/
│   │   ├── storage/
│   │   ├── messaging/
│   │   ├── styles/
│   │   ├── tests/
│   │   ├── public/
│   │   ├── wxt.config.ts
│   │   └── package.json
│   └── backend/                 # Chỉ tạo khi tới phase backend
├── packages/
│   ├── domain/
│   ├── google-api/
│   ├── translation/
│   ├── testing/
│   ├── config/
│   └── ui/
├── scripts/
└── fixtures/
```

Nếu monorepo gây phức tạp quá sớm, Phase 1 được phép bắt đầu bằng một app extension duy nhất. Quyết định phải ghi ADR. Không refactor monorepo chỉ để “đẹp”.

---

## 14. Các domain type chính

### Browser tab

```ts
export type BrowserTabRef = {
  id: number;
  windowId: number;
  groupId: number;
  index: number;
  pinned: boolean;
  active: boolean;
  title: string;
  url: string;
  faviconUrl?: string;
};
```

### Workspace file

```ts
export type WorkspaceFileType =
  | 'google-doc'
  | 'google-sheet'
  | 'google-slide'
  | 'google-form'
  | 'drive-folder'
  | 'drive-pdf'
  | 'office-file'
  | 'unknown';

export type WorkspaceFileRef = {
  browserTabId?: number;
  sourceUrl: string;
  fileId: string;
  type: WorkspaceFileType;
  title: string;
  activeInternalId?: string;
  order: {
    windowIndex: number;
    groupIndex: number;
    tabIndex: number;
  };
};
```

### Internal item

```ts
export type SheetRef = {
  kind: 'sheet';
  spreadsheetId: string;
  sheetId: number;
  title: string;
  index: number;
  hidden: boolean;
  rowCount?: number;
  columnCount?: number;
};

export type DocumentTabRef = {
  kind: 'document-tab';
  documentId: string;
  tabId: string;
  title: string;
  parentTabId?: string;
  index: number;
};

export type SlideRef = {
  kind: 'slide';
  presentationId: string;
  pageObjectId: string;
  index: number;
  title?: string;
};
```

### Job

```ts
export type JobStatus =
  | 'draft'
  | 'queued'
  | 'scanning'
  | 'copying'
  | 'extracting'
  | 'translating'
  | 'writing'
  | 'optimizing'
  | 'exporting'
  | 'completed'
  | 'partial_success'
  | 'failed'
  | 'cancelled'
  | 'paused';

export type WorkspaceJob = {
  id: string;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  status: JobStatus;
  inputFiles: WorkspaceFileRef[];
  actions: JobAction[];
  progress: JobProgress;
  checkpoints: JobCheckpoint[];
  results: JobResult[];
  errors: JobError[];
};
```

### Translation segment

```ts
export type TranslationSegment = {
  id: string;
  fileId: string;
  containerType: 'cell' | 'paragraph' | 'table-cell' | 'shape' | 'note';
  containerId: string;
  sourceLanguage?: string;
  targetLanguage: string;
  sourceText: string;
  protectedTokens: ProtectedToken[];
  styleMetadata?: unknown;
  context?: {
    heading?: string;
    rowHeader?: string;
    columnHeader?: string;
    slideTitle?: string;
    neighboringText?: string[];
  };
};
```

### Result

```ts
export type JobResult = {
  sourceFileId: string;
  sourceTitle: string;
  operation: string;
  outputFileId?: string;
  outputTitle?: string;
  outputUrl?: string;
  artifacts: ExportArtifact[];
  warnings: LayoutWarning[];
  status: 'success' | 'warning' | 'error';
};
```

---

## 15. Messaging

Không truyền object tùy ý giữa UI và service worker.

Phải có discriminated union:

```ts
export type ExtensionMessage =
  | { type: 'tabs.scan.request'; payload: ScanTabsInput }
  | { type: 'tabs.scan.response'; payload: ScanTabsResult }
  | { type: 'auth.token.request'; payload: AuthTokenInput }
  | { type: 'job.create.request'; payload: CreateJobInput }
  | { type: 'job.cancel.request'; payload: { jobId: string } }
  | { type: 'job.progress.event'; payload: JobProgressEvent };
```

- Validate payload bằng Zod.
- Message có request ID.
- Error có code, safe message và retryable flag.
- Không gửi raw token vào UI nếu không cần.
- Không log document content.

---

## 16. Error model

```ts
export type AppErrorCode =
  | 'AUTH_REQUIRED'
  | 'AUTH_DENIED'
  | 'TOKEN_EXPIRED'
  | 'INSUFFICIENT_SCOPE'
  | 'FILE_NOT_FOUND'
  | 'FILE_READ_ONLY'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'NETWORK_ERROR'
  | 'EXPORT_TOO_LARGE'
  | 'UNSUPPORTED_FILE'
  | 'TRANSLATION_FAILED'
  | 'LAYOUT_WARNING'
  | 'CANCELLED'
  | 'UNKNOWN';
```

Mỗi error phải có:

- `code`.
- `message`.
- `safeMessage`.
- `cause` nội bộ.
- `retryable`.
- `fileId` hoặc `jobId` nếu có.
- Không chứa secret hoặc toàn bộ nội dung tài liệu.

---

# PHẦN III — HỆ THỐNG CHỐNG MẤT CONTEXT CHO CODEX

## 17. Nguồn sự thật

Thứ tự ưu tiên:

1. Yêu cầu hiện tại của người dùng.
2. `AGENTS.md`.
3. `docs/EXECUTION_STATE.md`.
4. `docs/TASKS.md`.
5. Tài liệu master này.
6. `docs/DECISIONS.md`.
7. Code và test hiện có.
8. `docs/SESSION_LOG.md`.
9. Lịch sử hội thoại.

Không được dùng lịch sử hội thoại làm nguồn duy nhất.

---

## 18. File Codex phải tạo trong Phase 0

### 18.1 `AGENTS.md`

Giữ ngắn, chính xác, dưới giới hạn context hợp lý. Nội dung tối thiểu:

- Product goal.
- Repo layout.
- Build/test/lint commands.
- Architecture rules.
- Security rules.
- State protocol.
- Definition of done.
- Link tới master plan và state files.

Không copy toàn bộ master plan vào `AGENTS.md`.

### 18.2 `PLANS.md`

Template execution plan cho task lớn:

```md
# Execution Plan: <task>

## Goal
## Context
## Scope
## Non-goals
## Files expected to change
## Risks
## Implementation steps
## Tests
## Rollback
## Completion evidence
```

### 18.3 `docs/TASKS.md`

Bảng task chính thức:

```md
| ID | Phase | Task | Status | Depends on | Evidence |
|---|---|---|---|---|---|
| P02-T01 | 2 | Parse Workspace URLs | TODO | P01 | |
```

Status chỉ dùng:

```text
TODO
READY
IN_PROGRESS
BLOCKED
DONE
DEFERRED
```

Mỗi thời điểm chỉ có **một task chính `IN_PROGRESS`** cho agent hiện tại.

### 18.4 `docs/EXECUTION_STATE.md`

File ngắn, luôn cập nhật, tối đa khoảng 200 dòng:

```md
# Execution State

## Current phase
## Current task
## Goal
## Latest completed task
## Work completed
## Files changed
## Commands run and results
## Current blockers
## Decisions pending
## Known failures
## Exact next action
## Resume instructions
```

Đây là file đầu tiên Codex đọc khi resume.

### 18.5 `docs/DECISIONS.md`

Append-only decision log:

```md
## ADR-0001 — Use WXT

- Date:
- Status:
- Context:
- Decision:
- Alternatives:
- Consequences:
```

Quyết định đã accepted không được âm thầm thay đổi. Muốn thay phải tạo ADR mới supersede ADR cũ.

### 18.6 `docs/SESSION_LOG.md`

Mỗi phiên append một entry ngắn:

```md
## 2026-06-22 — Session 001

- Started from:
- Tasks completed:
- Verification:
- Commits:
- Remaining:
- Next:
```

Không ghi toàn bộ chat.

### 18.7 `docs/RISKS.md`

Theo dõi:

- OAuth verification.
- API quotas.
- 10 MB Drive export limit.
- MV3 service worker termination.
- Provider key exposure.
- Layout preservation limitations.
- Temporary file cleanup.
- Shared Drive behavior.
- Formula references khi copy selected sheets.

### 18.8 `docs/TEST_MATRIX.md`

Mapping requirement → test:

```md
| Requirement | Unit | Integration | E2E | Manual | Status |
```

---

## 19. Nghi thức bắt đầu mỗi phiên Codex

Codex phải làm theo đúng thứ tự:

1. Xác nhận đang ở repo root.
2. Chạy:

   ```bash
   git status --short --branch
   ```

3. Đọc:
   - `AGENTS.md`
   - `docs/EXECUTION_STATE.md`
   - `docs/TASKS.md`
   - phần phase hiện tại trong master plan
   - các ADR liên quan

4. Kiểm tra working tree:
   - Không ghi đè thay đổi không thuộc task.
   - Nếu có thay đổi từ phiên trước, xác định chúng có nằm trong current task không.

5. Chạy baseline nhỏ phù hợp:
   - `pnpm typecheck`
   - test target hiện tại
   - hoặc lệnh được ghi trong state.

6. Chọn đúng một task `READY`.
7. Mark `IN_PROGRESS`.
8. Ghi exact next action vào state.
9. Mới bắt đầu sửa code.

---

## 20. Nghi thức kết thúc mỗi task

1. Đọc lại acceptance criteria.
2. Chạy test liên quan.
3. Chạy typecheck.
4. Chạy lint.
5. Chạy build nếu task ảnh hưởng build.
6. Review diff.
7. Không để debug log hoặc secret.
8. Cập nhật:
   - `TASKS.md`.
   - `EXECUTION_STATE.md`.
   - `TEST_MATRIX.md`.
   - `DECISIONS.md` nếu có quyết định.
   - `SESSION_LOG.md`.
9. Tạo commit checkpoint nếu task đạt acceptance:
   ```text
   feat(scope): description
   fix(scope): description
   test(scope): description
   docs(scope): description
   chore(scope): description
   ```
10. Không push nếu người dùng chưa yêu cầu.
11. Chuyển task kế tiếp sang `READY`, nhưng không bắt đầu phase mới nếu chưa qua phase gate.

---

## 21. Quy tắc context budget

### Codex phải

- Đọc đúng section liên quan, không load toàn bộ tài liệu liên tục.
- Dùng `rg`, `sed`, PowerShell `Select-String` hoặc script để lấy section.
- Tóm tắt vào `EXECUTION_STATE.md`.
- Checkpoint trước khi `/compact`.
- Checkpoint trước khi đổi session.
- Dùng `/status` để theo dõi session.
- Dùng `/compact` khi thread dài.
- Dùng `/resume` để quay lại thread phù hợp.
- Dùng `/review` trước phase gate.
- Dùng `/plan` cho phase phức tạp.
- Có thể dùng `/goal` nếu tính năng có sẵn, nhưng file state vẫn là nguồn chính.

### Codex không được

- Paste toàn bộ master plan vào câu trả lời.
- Viết một plan khổng lồ trong chat rồi không cập nhật file.
- Thực hiện nhiều phase song song trong cùng working tree.
- Tự giả định task đã xong vì code “có vẻ đúng”.
- Bỏ qua state file vì “đã nhớ”.
- Ghi secret vào state/log.
- Tự sửa yêu cầu cũ mà không ghi ADR.

### Khi context còn ít

1. Dừng sửa code tại checkpoint an toàn.
2. Chạy test tối thiểu.
3. Cập nhật `EXECUTION_STATE.md`.
4. Cập nhật task status.
5. Commit nếu code ổn.
6. Ghi resume instructions.
7. Dùng `/compact` hoặc mở phiên mới.
8. Phiên mới bắt đầu bằng prompt resume.

---

## 22. Quy tắc Git

- Branch chính phát triển:
  ```text
  develop
  ```
- Mỗi phase:
  ```text
  phase/00-bootstrap
  phase/01-foundation
  phase/02-tab-collector
  ...
  ```
- Không force push.
- Không rewrite history nếu không được yêu cầu.
- Không commit `.env`.
- Không commit token, API key, OAuth client secret.
- Không commit build output nếu không cần.
- Commit nhỏ, có ý nghĩa.
- Mỗi commit phải build/test theo phạm vi.
- Phase gate có thể squash sau, nhưng không squash trong lúc đang debug.

---

## 23. Definition of Done chung

Một task chỉ được đánh dấu `DONE` khi:

- Đúng scope.
- Không phá chức năng cũ.
- Có tests phù hợp.
- Typecheck pass.
- Lint pass.
- Build pass nếu áp dụng.
- Không có secret.
- Error handling rõ.
- Accessibility cơ bản.
- Documentation cập nhật.
- State cập nhật.
- Diff được review.
- Acceptance criteria có evidence.

---

# PHẦN IV — ROADMAP THỰC THI

# PHASE 0 — Repository Bootstrap và Codex Memory System

## Mục tiêu

Tạo repository an toàn, tài liệu trạng thái và quy trình Codex trước khi code sản phẩm.

## Task

### P00-T01 — Inspect environment

- Xác nhận:
  - OS.
  - Node.
  - pnpm.
  - Git.
  - Codex.
- Không tự nâng cấp global tool nếu chưa cần.
- Ghi version vào session log.
- Nếu repo chưa có Git, `git init`.
- Kiểm tra remote nhưng không push.

### P00-T02 — Create durable Codex files

Tạo:

- `AGENTS.md`.
- `PLANS.md`.
- `docs/TASKS.md`.
- `docs/EXECUTION_STATE.md`.
- `docs/DECISIONS.md`.
- `docs/SESSION_LOG.md`.
- `docs/RISKS.md`.
- `docs/TEST_MATRIX.md`.

### P00-T03 — Extract stable product docs

Từ master plan tạo:

- `docs/PRODUCT_SPEC.md`.
- `docs/ARCHITECTURE.md`.
- `docs/API_SCOPES.md`.
- `docs/DATA_HANDLING.md`.

Không copy vô nghĩa. Tách phần ổn định, dễ đọc.

### P00-T04 — Create repository safety files

- `.gitignore`.
- `.editorconfig`.
- `.env.example`.
- `SECURITY.md`.
- `PRIVACY.md` draft.
- `CONTRIBUTING.md`.
- `README.md` skeleton.

### P00-T05 — Initialize task board

Chuyển toàn bộ task ID trong tài liệu này vào `docs/TASKS.md`.

- Phase 0 task đúng status.
- Task đầu Phase 1 là `READY` sau phase gate.
- Các task còn lại `TODO`.

## Acceptance criteria

- Codex có thể mở phiên mới và xác định chính xác next task chỉ bằng repo files.
- `AGENTS.md` không quá dài.
- `EXECUTION_STATE.md` có exact next action.
- Không có code app giả.
- Git clean sau commit.

## Verification

```bash
git status --short
git diff --check
```

## Suggested commit

```text
chore(repo): bootstrap Codex execution system
```

## Phase gate

Codex báo:

- Files created.
- Current state.
- Next phase.
- Không tự bước sang Phase 1 trong cùng turn nếu user không yêu cầu chế độ liên tục.

---

# PHASE 1 — Extension Foundation

## Mục tiêu

Tạo extension shell có thể build, load unpacked và hiển thị side panel.

## Task

### P01-T01 — Scaffold project

- Dùng WXT + React + TypeScript.
- Chọn pnpm.
- Strict TypeScript.
- Ghi exact tool versions.
- Không thêm backend.
- Không thêm dependencies không dùng.

### P01-T02 — Configure quality tools

- ESLint.
- Prettier.
- Typecheck.
- Vitest.
- React Testing Library.
- Scripts:

```json
{
  "dev": "...",
  "build": "...",
  "zip": "...",
  "lint": "...",
  "format": "...",
  "format:check": "...",
  "typecheck": "...",
  "test": "...",
  "test:watch": "...",
  "test:e2e": "...",
  "check": "..."
}
```

### P01-T03 — Side panel shell

UI tối thiểu:

- Header.
- Navigation:
  - Collect.
  - Process.
  - Jobs.
  - Results.
  - Settings.
- Empty states.
- Error boundary.
- Loading skeleton.
- Responsive theo chiều rộng side panel.

### P01-T04 — Background service worker

- Top-level event registration.
- Install/update handler.
- Message ping.
- Safe logger.
- No in-memory-only persistent state.

### P01-T05 — Runtime messaging foundation

- Typed messages.
- Request ID.
- Timeout.
- Error serialization.
- Unit tests.

### P01-T06 — Storage foundation

- Settings repository.
- IndexedDB adapter skeleton.
- Schema version.
- Migration test.
- Reset development data command.

### P01-T07 — CI

GitHub Actions:

- install frozen lockfile.
- format check.
- lint.
- typecheck.
- tests.
- build.
- upload build artifact.

## Acceptance criteria

- `pnpm dev` chạy.
- Extension load unpacked được.
- Toolbar icon mở side panel.
- Side panel tồn tại khi đổi tab.
- Ping UI ↔ background hoạt động.
- Reload service worker không làm UI crash.
- CI xanh.

## Tests

- Render side panel.
- Messaging success/error/timeout.
- Storage round trip.
- Build smoke test.

## Suggested commits

```text
chore(extension): scaffold WXT React project
feat(shell): add side panel application shell
feat(core): add typed runtime messaging
test(core): add foundation tests
```

---

# PHASE 2 — Browser Tab Collector

## Mục tiêu

Quét browser tabs, nhận diện Google Workspace URL, chọn và copy danh sách theo đúng thứ tự.

## Task

### P02-T01 — URL parser

Hỗ trợ parse:

- `/document/d/{id}`.
- `/spreadsheets/d/{id}`.
- `/presentation/d/{id}`.
- `/forms/d/{id}` và form variants.
- Drive file/folder URLs.
- `gid`.
- Docs tab identifier nếu có trong URL.
- Slides page object ID nếu có.
- Query/hash không làm mất file ID.

Parser phải là pure functions, có fixture test.

### P02-T02 — Scan tabs adapter

- Current window.
- All windows.
- Current group.
- Selected list.
- Giữ order.
- Handle tab không có URL.
- Handle Chrome internal pages.
- Không yêu cầu host permissions rộng nếu không cần.

### P02-T03 — Normalize và deduplicate

Dedupe modes:

- Exact URL.
- Same Workspace file ID.
- Same file + internal item.
- No dedupe.

Giữ first occurrence order.

### P02-T04 — Collector UI

- Scope selector.
- Search.
- File type filter.
- Checkbox.
- Select all.
- Invert selection.
- Pinned toggle.
- Duplicate toggle.
- Group theo window.
- Group theo browser tab group.
- Hiển thị title, domain, type, order.

### P02-T05 — Output formatter

Format:

- URL only.
- Title only.
- Title + URL.
- Markdown list.
- Markdown table.
- CSV.
- JSON.
- HTML anchors.
- Custom template.

Custom tokens:

```text
{index}
{title}
{url}
{domain}
{fileType}
{fileId}
{windowIndex}
{tabIndex}
```

### P02-T06 — Clipboard và download

- Copy clipboard.
- Download TXT/MD/CSV/JSON/HTML.
- Filename template.
- UTF-8.
- CSV escaping đúng.
- Toast.

### P02-T07 — Saved sessions

- Lưu named collection.
- Rename.
- Duplicate.
- Delete.
- Open URLs lại.
- Import/export JSON.
- Schema validation.
- Không tự mở quá nhiều tab mà không cảnh báo.

## Acceptance criteria

- Thứ tự output khớp Chrome.
- Toggle title hoạt động.
- Parse đúng fixtures.
- Duplicate modes đúng.
- Unicode title đúng.
- CSV mở được.
- Saved session phục hồi sau browser restart.
- Không cần Google OAuth.

## Tests

- URL parser table-driven tests.
- Order tests.
- Dedupe tests.
- Format snapshots.
- CSV injection mitigation:
  - Cell bắt đầu `=`, `+`, `-`, `@` phải được xử lý an toàn khi export CSV/XLSX.
- UI interaction tests.

## Suggested commit

```text
feat(collector): scan and export ordered browser tabs
```

---

# PHASE 3 — Google OAuth và API Client Foundation

## Mục tiêu

Đăng nhập Google an toàn, kiểm soát scope và tạo API client ổn định.

## Task

### P03-T01 — Google Cloud setup guide

Tạo `docs/GOOGLE_CLOUD_SETUP.md`:

- Create Cloud project.
- Enable Drive, Sheets, Docs, Slides APIs.
- Configure OAuth consent.
- Create Chrome extension OAuth client.
- Development extension ID.
- Production extension ID.
- Test users.
- Authorized domains.
- Không yêu cầu client secret trong extension.
- Separate development/production.

### P03-T02 — Scope matrix

Trong `docs/API_SCOPES.md`, mapping:

| Feature | API | Scope | Why | Phase |
|---|---|---|---|---|

Mục tiêu dùng quyền hẹp nhất.

Ưu tiên xem xét:

```text
https://www.googleapis.com/auth/drive.file
https://www.googleapis.com/auth/spreadsheets
https://www.googleapis.com/auth/documents
https://www.googleapis.com/auth/presentations
```

Codex phải xác minh scope chính thức trước implementation.

### P03-T03 — Auth service

- Interactive login.
- Non-interactive token retrieval.
- Token invalidation.
- Logout.
- Revocation instruction.
- Auth state.
- Permission denied.
- Incremental authorization nếu khả thi.
- Không log token.

### P03-T04 — Google API base client

- Base URL.
- Authorization header.
- Timeout.
- Abort.
- JSON parse safety.
- Binary response.
- Retry.
- Backoff.
- 401 refresh once.
- 403 mapping.
- 429 mapping.
- `Retry-After`.
- Request correlation ID.
- Redacted logs.

### P03-T05 — Mock server/fixtures

- Auth mock.
- Drive mock.
- Sheets mock.
- Docs mock.
- Slides mock.
- Rate limit fixture.
- Permission fixture.

### P03-T06 — Auth UI

- Connect Google.
- Explain permissions.
- Connected account.
- Disconnect.
- Scope status.
- Error recovery.

## Acceptance criteria

- Auth success/denied/expired được xử lý.
- Token không xuất hiện trong logs.
- API client retry đúng.
- Logout clear app auth state.
- UI vẫn dùng được Tab Collector khi chưa login.
- Tests không gọi Google thật.

## Manual verification

- Login bằng test account.
- Cancel consent.
- Remove permission rồi retry.
- Browser restart.

## Suggested commit

```text
feat(auth): add Google OAuth and resilient API client
```

---

# PHASE 4 — File Resolver và Internal Structure Explorer

## Mục tiêu

Từ browser tab hoặc Picker, resolve file và hiển thị cấu trúc bên trong.

## Task

### P04-T01 — Drive metadata adapter

- `files.get`.
- Fields tối thiểu.
- MIME mapping.
- Shortcut resolution.
- Capability flags.
- Shared Drive flags.
- Permission mapping.
- Not found/read-only errors.

### P04-T02 — Google Picker integration

- Cho người dùng chủ động chọn file.
- Filter Docs/Sheets/Slides.
- Multiple select.
- Merge với file scan từ browser.
- Dedupe.

### P04-T03 — Sheets structure resolver

- Spreadsheet metadata.
- Sheet properties.
- Hidden.
- Grid size.
- Index.
- Named ranges.
- Active `gid`.
- Không lấy toàn bộ cell content nếu chưa cần.

### P04-T04 — Docs tabs resolver

- Document metadata.
- Include tabs content chỉ khi cần.
- Tab tree.
- Child tab.
- Titles.
- Stable IDs.
- Lazy loading.

### P04-T05 — Slides resolver

- Presentation metadata.
- Slide IDs.
- Order.
- Notes presence.
- Thumbnail strategy.
- Lazy thumbnail fetch.

### P04-T06 — Explorer UI

- File list bên trái.
- Internal items bên phải.
- Checkbox tri-state.
- Select visible/all.
- Hidden item badge.
- Read-only badge.
- Active item badge.
- Loading/error per file.
- Retry per file.

### P04-T07 — Selection persistence

- Persist draft selection.
- Rehydrate.
- Detect file changed since scan.
- Refresh metadata.

## Acceptance criteria

- Nhiều file resolve độc lập.
- Một file lỗi không block file khác.
- Chọn sheet/document tab/slide cụ thể.
- Không tải content nặng trước khi user chọn action.
- Permission state rõ.
- State phục hồi sau side panel reload.

## Tests

- MIME mapping.
- Shortcut.
- Sheet hidden/index.
- Docs nested tabs.
- Slides order.
- Partial API failure.

## Suggested commit

```text
feat(explorer): resolve Workspace files and internal structure
```

---

# PHASE 5 — Export Engine

## Mục tiêu

Export file và internal items sang định dạng phù hợp, trước khi thêm translation.

## Task

### P05-T01 — Export domain model

```ts
type ExportFormat = ...
type ExportScope = ...
type ExportDestination = ...
type PdfOptions = ...
```

- Validation.
- Compatibility matrix.
- UI không cho chọn format không hỗ trợ.

### P05-T02 — Full file Drive export

- Sheets → XLSX/PDF/ODS.
- Docs → DOCX/PDF/TXT/HTML/EPUB khi hỗ trợ.
- Slides → PPTX/PDF/TXT khi hỗ trợ.
- Binary download.
- File naming.
- 10 MB export error mapping.

### P05-T03 — Single sheet export

- CSV/TSV.
- PDF.
- XLSX strategy.
- Preserve user-selected sheet.

Không dựa vào undocumented URL export cho core production nếu có API ổn định thay thế.

### P05-T04 — Selected sheets export

Strategy:

1. Create temporary spreadsheet.
2. Copy selected sheets via `copyTo`.
3. Reorder.
4. Remove default sheet.
5. Rename.
6. Export.
7. Delete temp file.
8. Nếu cleanup thất bại, ghi cleanup task.

Phải cảnh báo:

- Formula tham chiếu sheet không được chọn có thể lỗi.
- External data sources có thể không đầy đủ.
- Bound Apps Script không được giả định là preserved.
- Charts/protected ranges cần test thực tế.

### P05-T05 — Separate artifact mode

- Mỗi sheet thành PDF/CSV/XLSX riêng.
- Naming:
  ```text
  {spreadsheetName} - {sheetName}.{ext}
  ```
- ZIP nếu nhiều file.

### P05-T06 — PDF options model

- Orientation.
- Paper size.
- Fit width/page.
- Margins.
- Gridlines.
- Page numbers.
- Repeat frozen rows.
- Header/footer.

Nếu một option không được API chính thức hỗ trợ ổn định, UI phải:
- Ẩn.
- Hoặc đánh dấu experimental.
- Không giả vờ thành công.

### P05-T07 — Destination adapter

- Download local.
- Save to Drive.
- Both.
- Destination folder.
- Conflict policy:
  - skip.
  - overwrite không dùng nếu API không an toàn.
  - add counter.
  - timestamp.

### P05-T08 — Temporary file cleanup

- Track temp file IDs.
- Try/finally.
- Retry cleanup.
- Cleanup page trong Settings.
- Không xóa file không do app tạo.
- Tag app-created temporary files nếu có thể.

## Acceptance criteria

- Export full Sheets/Docs/Slides.
- Export selected sheets.
- Failure cleanup không mất dấu.
- Filename Unicode đúng.
- Cancel không tạo artifact không kiểm soát.
- Export result có metadata.
- Các giới hạn được hiển thị.

## Tests

- Format compatibility.
- MIME mapping.
- Binary response.
- Temp pipeline state machine.
- Cleanup retry.
- Formula warning.
- Large export error.

## Suggested commit

```text
feat(export): add Workspace file and selected-sheet exports
```

---

# PHASE 6 — Persistent Job Manager và Result Center

## Mục tiêu

Biến các thao tác thành job có thể phục hồi sau service worker restart.

## Task

### P06-T01 — Job state machine

- Allowed transitions.
- Invalid transition error.
- Idempotency.
- Per-file subjob.
- Per-action step.
- Cancellation token.
- Pause/resume semantics.

### P06-T02 — Persistent job repository

- IndexedDB.
- Transaction.
- Schema migration.
- Job events.
- Compaction.
- Retention.
- Corruption recovery.

### P06-T03 — Job runner

- Claim job.
- Execute step.
- Persist checkpoint.
- Recover stale running job.
- Retry policy.
- Max attempts.
- Backoff.
- Per-file isolation.

### P06-T04 — Service worker restart recovery

- Simulated restart.
- Resume exactly at safe checkpoint.
- Idempotent temp file handling.
- Duplicate artifact prevention.
- Alarm/event wake-up nếu cần.

### P06-T05 — Progress UI

- Overall.
- Per file.
- Per step.
- Current action.
- Estimated items, không hứa thời gian.
- Cancel.
- Pause.
- Retry.

### P06-T06 — Result Center

- Result table/cards.
- Source.
- Output.
- Format.
- Status.
- Warning.
- Open.
- Copy link.
- Copy all links.
- Export manifest CSV/JSON/Markdown.
- Filter.
- Re-run.

### P06-T07 — History và retention

- Search.
- Date filter.
- Delete job metadata.
- Delete generated temporary artifacts.
- Keep output file by default.
- Configurable retention.

## Acceptance criteria

- Kill/reload service worker giữa job, job resume.
- Side panel reload không mất progress.
- Một file fail → partial success.
- Result links giữ input order.
- Retry không tạo duplicate ngoài ý muốn.
- Cancel có trạng thái cuối rõ.

## Tests

- State transition table.
- Crash recovery.
- Retry.
- Cancellation.
- Partial success.
- IndexedDB migration.
- Result order.

## Suggested commit

```text
feat(jobs): add persistent execution and result center
```

---

# PHASE 7 — Translation Architecture

## Mục tiêu

Tạo translation engine độc lập provider, có segmentation, glossary và preview.

## Task

### P07-T01 — Provider interface

```ts
interface TranslationProvider {
  id: string;
  capabilities(): ProviderCapabilities;
  detectLanguage(input: DetectLanguageInput): Promise<DetectLanguageResult>;
  translate(input: TranslateBatchInput): Promise<TranslateBatchResult>;
  estimate?(input: EstimateInput): Promise<EstimateResult>;
}
```

### P07-T02 — Mock provider

- Deterministic.
- Không gọi mạng.
- Dùng cho unit/E2E.
- Có mode lỗi từng segment.
- Có mode rate limit.

### P07-T03 — Provider configuration

- Provider selection.
- Model selection nếu phù hợp.
- Target language.
- Temperature cố định thấp nếu dùng LLM.
- Timeout.
- Concurrency.
- Retry.
- Cost metadata.
- Secret policy.

### P07-T04 — Secret strategy

Beta BYOK:

- Không lưu mặc định.
- Session-only default.
- “Remember on this device” phải có warning.
- Không tuyên bố encrypted nếu chỉ là local storage.
- Không log.
- Clear button.

Production:

- Backend proxy.
- Server secret manager.
- Per-user quota.
- Không gửi provider secret tới extension.

Ghi ADR trước khi triển khai real provider.

### P07-T05 — Segmenter

- Paragraph.
- Cell.
- Table cell.
- Shape.
- Notes.
- Chunk theo giới hạn provider.
- Stable segment IDs.
- Context grouping.
- Preserve ordering.

### P07-T06 — Protected tokens

Protect:

- URLs.
- Emails.
- Formulas.
- Code blocks.
- Inline code.
- Placeholders:
  - `{{name}}`
  - `${name}`
  - `%s`
  - `%1$d`
  - `{0}`
  - `:name`
- IDs/SKUs theo rule.
- Brand names từ glossary.

Token collision tests bắt buộc.

### P07-T07 — Glossary

- Project glossary.
- Source/target.
- Never translate.
- Case sensitivity.
- Import/export CSV.
- Conflict validation.
- Apply pre/post translation.
- Consistency check.

### P07-T08 — Translation review model

- Source.
- Target.
- Status.
- Warning.
- Manual edit.
- Retry.
- Provider used.
- Cost/usage.
- Diff.

### P07-T09 — Estimation

- File count.
- Segment count.
- Character count.
- Approximate tokens.
- Provider request count.
- Estimate marked “approximate”.
- No false precision.

### P07-T10 — Real provider adapter

Chỉ implement provider đầu tiên sau ADR. Chọn dựa trên:

- API access.
- CORS.
- Key safety.
- Cost.
- Glossary.
- Language support.
- Terms.

Không hardcode provider làm domain dependency.

## Acceptance criteria

- Mock translation full flow.
- Protected tokens round-trip.
- Glossary applies.
- Cancel works.
- Failed segment retry.
- Preview editable.
- Provider can be swapped.
- No secret in logs/state export.

## Tests

- Placeholder fuzz tests.
- Chunk boundary.
- Unicode.
- RTL.
- CJK.
- Glossary conflict.
- Retry.
- Deterministic mock.

## Suggested commit

```text
feat(translation): add provider-independent translation engine
```

---

# PHASE 8 — Google Sheets Translation và Layout

## Mục tiêu

Dịch selected sheets/ranges an toàn, giữ formula/style và tối ưu layout.

## Task

### P08-T01 — Sheets content extractor

- Read selected ranges.
- Separate formula vs effective/display value.
- Detect text cells.
- Skip blank.
- Skip numeric/date/boolean.
- Preserve notes if selected.
- Context:
  - row header.
  - column header.
  - neighboring labels.
- Avoid reading unused grid.

### P08-T02 — Duplicate target spreadsheet

- Copy source.
- Naming template.
- Destination folder.
- Do not modify source.
- Track output ID.
- Verify copy accessible.

### P08-T03 — Translation write-back

- Batch writes.
- Stable address mapping.
- No formula overwrite.
- Preserve formatting.
- Concurrency limit.
- Partial failure.
- Idempotent checkpoints.

### P08-T04 — Sheet name translation

Option:

- Off by default.
- On with validation.
- Max length.
- Invalid characters.
- Duplicate names.
- Formula reference implications warning.

### P08-T05 — Layout optimizer: Strict

- No automatic dimension changes.
- Detect likely clipping.
- Generate warnings.

### P08-T06 — Layout optimizer: Balanced

- Wrap translated cells.
- Auto-resize selected rows/columns.
- Apply max width.
- Preserve manually fixed dimensions when configured.
- Skip merged regions or handle carefully.

### P08-T07 — Layout optimizer: Fit content

- More aggressive resize.
- Row height expansion.
- Column width expansion within cap.
- Warning if still clipped.

### P08-T08 — Preserve structures

Verify and test:

- Merge.
- Data validation.
- Conditional formatting.
- Frozen panes.
- Filters.
- Charts.
- Protected ranges.
- Hidden rows/columns.
- Named ranges.

Không claim preserved nếu test chưa chứng minh.

### P08-T09 — Translation preview

- Sheet → range tree.
- Source/target table.
- Search warnings.
- Manual edit.
- Approve all.
- Re-run selected.
- Continue to write.

### P08-T10 — Post-translation export

Trong một job:

```text
copy → extract → translate → review/approve → write → optimize → export → results
```

## Acceptance criteria

- Source unchanged.
- Formula byte-for-byte unchanged.
- Selected sheets only.
- Unicode and RTL.
- Layout mode works.
- Warnings visible.
- Output links returned.
- Export after translation works.
- Crash recovery.

## Test fixtures

- Basic text.
- Formulas.
- Array formulas.
- Merge.
- Hidden sheet.
- 50 sheets.
- Large used range.
- Vietnamese → English.
- English → German.
- English → Japanese.
- English → Arabic.
- Placeholders.
- URLs.
- Product IDs.

## Suggested commit

```text
feat(sheets): translate selected sheets with layout optimization
```

---

# PHASE 9 — Google Docs Translation

## Mục tiêu

Dịch một/nhiều document tabs, giữ style và cấu trúc.

## Task

### P09-T01 — Docs content model

- Document tabs.
- Child tabs.
- Body.
- Paragraph.
- Text run.
- Tables.
- Headers/footers.
- Footnotes nếu API hỗ trợ.
- Inline objects.
- Links.
- Lists.

### P09-T02 — Range mapping

Docs indexes có thể thay đổi sau replacement.

Phải thiết kế:

- Process từ cuối về đầu khi dùng index.
- Stable anchor strategy nếu có.
- Batch size.
- Re-fetch khi cần.
- Không giả định index không đổi.

### P09-T03 — Segment extraction

- Group text runs hợp lý.
- Preserve style spans.
- Protect links.
- Protect code-like text.
- Heading context.
- Table row/column context.
- Skip empty.

### P09-T04 — Duplicate và write

- Copy.
- Rename.
- Translate selected document tabs.
- Preserve unselected tabs.
- Batch update.
- Partial error mapping.

### P09-T05 — Style preservation

- Paragraph style.
- Heading.
- Bold/italic/underline.
- Font.
- Color.
- Link.
- Lists.
- Indentation.
- Table structure.

### P09-T06 — RTL support

- Direction.
- Alignment.
- List behavior.
- Mixed LTR/RTL warning.

### P09-T07 — Docs review

- Tree by document tab.
- Heading.
- Paragraph preview.
- Manual edit.
- Warnings.

### P09-T08 — Docs export

- PDF.
- DOCX.
- TXT.
- HTML.
- EPUB when supported.

## Acceptance criteria

- Selected document tabs only.
- Child tabs retained.
- Source unchanged.
- Styles tested.
- Tables preserved.
- Links preserved.
- No index corruption.
- Export works.
- Warnings for unsupported elements.

## Tests

- Nested tabs.
- Heading/list/table.
- Mixed styles.
- Hyperlinks.
- Long German translation.
- RTL.
- Footnote if supported.
- Image unaffected.

## Suggested commit

```text
feat(docs): translate document tabs while preserving structure
```

---

# PHASE 10 — Google Slides Translation

## Mục tiêu

Dịch selected slides và notes, phát hiện overflow.

## Task

### P10-T01 — Slides content model

- Slide.
- Shape.
- Text range.
- Table.
- Grouped elements.
- Notes.
- Master/layout references.
- Image placeholders.

### P10-T02 — Extract segments

- Slide title context.
- Shape order.
- Table context.
- Notes optional.
- Preserve style runs.
- Skip charts/images unless OCR future.

### P10-T03 — Duplicate và write

- Copy presentation.
- Selected slides only.
- Preserve others.
- Replace text safely.
- Batch updates.
- Idempotent checkpoints.

### P10-T04 — Overflow detection

Heuristics:

- Character growth ratio.
- Text box dimensions.
- Font size.
- Line count estimate.
- Language-specific expansion.
- Mark uncertain.

Không tuyên bố đo pixel hoàn hảo nếu API không cung cấp.

### P10-T05 — Layout modes

#### Strict
- Không resize.
- Warnings only.

#### Balanced
- Giảm font trong min/max.
- Điều chỉnh line spacing nhẹ.
- Expand shape nếu không overlap đáng kể.

#### Fit content
- Aggressive font reduction trong threshold.
- Shape expansion.
- Warning nếu không fit.

### P10-T06 — Visual regression workflow

- Export/thumbnail before and after.
- Manual screenshot checklist.
- Optional Playwright-assisted review.
- Không cần pixel-perfect automated comparison ở MVP.

### P10-T07 — Slides export

- PDF.
- PPTX.
- TXT nếu supported.
- Individual slide images future/experimental.

## Acceptance criteria

- Selected slides only.
- Notes option works.
- Source unchanged.
- Style preservation tested.
- Overflow warnings.
- Layout modes.
- Export works.

## Tests

- Text box.
- Table.
- Grouped shape.
- Long translation.
- Small font.
- Notes.
- Mixed formatting.
- CJK/RTL.

## Suggested commit

```text
feat(slides): translate selected slides and detect overflow
```

---

# PHASE 11 — Multi-file, Multi-language, Presets và History

## Mục tiêu

Hoàn thiện workflow hàng loạt thực tế.

## Task

### P11-T01 — Multi-language fan-out

Một source có thể tạo:

```text
Source
├── English copy
├── Japanese copy
└── German copy
```

- Independent subjobs.
- Naming.
- Cost estimate.
- Result grouping.
- Retry one language.

### P11-T02 — Action pipeline builder

Actions:

- Copy links only.
- Duplicate only.
- Translate.
- Optimize layout.
- Export.
- Save to Drive.
- Download.
- Generate manifest.

Validate ordering and compatibility.

### P11-T03 — Presets

Examples:

- “Translate Sheets VI → EN + XLSX”.
- “Export active sheets to PDF”.
- “Copy all Workspace links as Markdown”.
- “Create EN/JA copies and save to folder”.

Preset includes no secret.

### P11-T04 — History

- Search.
- Filter.
- Re-run.
- Duplicate config.
- Retention.
- Delete metadata.

### P11-T05 — Batch limits

- Max files.
- Max segments.
- Concurrency.
- Provider quota.
- Large job warning.
- User-configurable safe limits.

### P11-T06 — Result manifest

Formats:

- Markdown.
- CSV.
- JSON.
- XLSX.

Fields:

- Input order.
- Source title/link.
- Target language.
- Actions.
- Output title/link.
- Artifact names.
- Status.
- Warnings.
- Timestamp.
- Provider, without secret.

## Acceptance criteria

- Multiple files × multiple languages.
- Result order deterministic.
- Partial retries.
- Preset re-run.
- No secret stored in preset.
- History survives restart.

## Suggested commit

```text
feat(workflows): add multi-language batches and reusable presets
```

---

# PHASE 12 — Security, Privacy và OAuth Readiness

## Mục tiêu

Chuẩn bị extension cho người dùng thật và quá trình review.

## Task

### P12-T01 — Threat model

Assets:

- Google OAuth token.
- Provider API key.
- Document content.
- File IDs.
- Result links.
- User settings.

Threats:

- XSS trong extension page.
- Malicious document text.
- CSV injection.
- Token leakage.
- Log leakage.
- Overbroad permissions.
- Supply-chain dependency.
- Message spoofing.
- Untrusted URL.
- Temporary file deletion mistakes.

### P12-T02 — Content Security Policy

- No remote code.
- No unsafe eval.
- Strict CSP.
- Dependency audit.
- Sanitize HTML output.
- Escape title and content.

### P12-T03 — Permission audit

- Remove unused Chrome permissions.
- Remove unused host permissions.
- Scope justification.
- Optional permissions where appropriate.
- Permission explanation UI.

### P12-T04 — Secret handling

- Redaction tests.
- No secret in exported diagnostics.
- No secret in error reports.
- Session-only default.
- Backend proxy plan.

### P12-T05 — Data retention

- What stored.
- Why.
- Where.
- How long.
- Clear all local data.
- Delete history.
- Cleanup temporary files.
- Revoke access instructions.

### P12-T06 — Privacy documents

- Privacy policy.
- Data handling.
- Provider disclosure.
- No sale claim only if true.
- Analytics disclosure.
- Support contact placeholder.
- Terms draft.

### P12-T07 — OAuth verification evidence

- Scope table.
- Demo steps.
- Screenshots checklist.
- Video script.
- Test account instructions.
- Domain verification checklist.

## Acceptance criteria

- Security review no high severity known issue.
- Secrets redacted.
- CSP valid.
- Permission list minimal.
- Clear data button works.
- Privacy docs reflect actual behavior.
- OAuth evidence ready.

## Suggested commit

```text
security: harden extension and document data handling
```

---

# PHASE 13 — Testing, Reliability và Performance

## Mục tiêu

Đảm bảo sản phẩm chịu được lifecycle thực tế và dữ liệu lớn.

## Task

### P13-T01 — Unit coverage

Priority:

- URL parser.
- Dedupe.
- Formatter.
- State machine.
- Retry.
- Token protector.
- Glossary.
- Range mapping.
- Naming.
- Error mapping.

Coverage không thay thế test chất lượng.

### P13-T02 — Integration tests

- Chrome adapter mocks.
- Google API mock server.
- IndexedDB.
- Job recovery.
- Export pipeline.
- Translation pipeline.

### P13-T03 — Extension E2E

- Load unpacked extension.
- Open side panel.
- Scan fixture tabs.
- Copy output.
- Run mock job.
- Reload extension.
- Resume.
- View result.

### P13-T04 — Real Google manual matrix

Dùng dedicated test account và fixture docs.

- Read-only.
- Editor.
- Shared Drive.
- Hidden sheets.
- Nested Docs tabs.
- Large Slides.
- Permission revoked.
- Quota/rate limit.

Không chạy destructive test trên dữ liệu thật.

### P13-T05 — Performance

Budgets:

- Side panel initial render.
- Scan 500 tabs.
- Resolve 50 files.
- UI virtualization.
- IndexedDB query.
- Memory.
- Segment batching.
- API concurrency.

### P13-T06 — Fault injection

- Network offline.
- 401.
- 403.
- 404.
- 429.
- 5xx.
- Browser restart.
- Service worker restart.
- Provider timeout.
- Temp cleanup fail.
- User cancels.

### P13-T07 — Accessibility

- Keyboard.
- Focus.
- Labels.
- Contrast.
- Screen reader names.
- Error announcements.
- Reduced motion.
- No color-only status.

## Acceptance criteria

- Full check passes.
- Critical workflows E2E.
- Restart recovery proven.
- Faults map to actionable messages.
- No unbounded list rendering.
- Accessibility baseline.

## Suggested commit

```text
test: harden core workflows and lifecycle recovery
```

---

# PHASE 14 — Product UX, i18n và Onboarding

## Mục tiêu

Làm extension dễ hiểu, đặc biệt phân biệt browser tab và internal item.

## Task

### P14-T01 — Information architecture

Steps:

1. Collect.
2. Select files.
3. Select internal content.
4. Choose actions.
5. Review.
6. Run.
7. Results.

### P14-T02 — Onboarding

- Local-only collector demo.
- Connect Google later.
- Permission explanation.
- Sample workflow.
- Safety defaults.

### P14-T03 — Localization

UI languages:

- English.
- Vietnamese.

Architecture sẵn sàng thêm ngôn ngữ.

Không dùng UI strings hardcoded trong component.

### P14-T04 — Empty/error states

- No Workspace tabs.
- No permission.
- Read-only.
- Unsupported format.
- No translation provider.
- Job recovered.
- Partial success.

### P14-T05 — Diagnostics export

- App version.
- Browser version.
- Job IDs.
- Status.
- Error codes.
- No document content.
- No token.
- No API key.

## Acceptance criteria

- Người mới chạy local collector không cần login.
- Flow rõ.
- Keyboard usable.
- EN/VI hoạt động.
- Diagnostics safe.

## Suggested commit

```text
feat(ux): add onboarding localization and safe diagnostics
```

---

# PHASE 15 — Packaging và Chrome Web Store Release

## Mục tiêu

Tạo release candidate có thể submit.

## Task

### P15-T01 — Versioning

- SemVer.
- Changelog.
- Build metadata.
- Git tag policy.
- Migration compatibility.

### P15-T02 — Production build

- No source maps công khai nếu chứa info không mong muốn.
- No development flags.
- No mock provider.
- Correct OAuth client.
- Correct permissions.
- Deterministic zip.

### P15-T03 — Store assets

- Icon sizes.
- Screenshots.
- Promo images.
- Description.
- Feature list.
- Permission justification.
- Support URL.
- Privacy URL.
- Demo video.

### P15-T04 — Release checklist

- Clean install.
- Upgrade.
- OAuth.
- Collector.
- Export.
- Translation.
- Recovery.
- Clear data.
- Revoke.
- Privacy.
- License audit.

### P15-T05 — Rollout

- Internal testing.
- Closed beta.
- Limited rollout.
- Monitor.
- Rollback plan.
- Bug report template.

## Acceptance criteria

- Release zip builds from clean checkout.
- Store listing truthful.
- Privacy matches app.
- No development credentials.
- Upgrade migration tested.
- Rollback documented.

## Suggested commit

```text
chore(release): prepare Chrome Web Store release candidate
```

---

# PHASE 16 — Production Backend và Team Features

## Mục tiêu

Nâng từ local/BYOK beta thành sản phẩm production có quản lý quota và team.

Phase này chỉ bắt đầu sau khi local workflow ổn định.

## Task

### P16-T01 — Backend ADR

Quyết định:

- Fastify vs NestJS.
- Database.
- Queue.
- Hosting.
- Auth.
- Data retention.
- Region.
- Cost.

### P16-T02 — Auth handoff

- Extension identity.
- Backend session.
- Google token handling strategy.
- CSRF/state.
- Token rotation.
- No long-lived token in logs.

### P16-T03 — Translation proxy

- Provider secrets server-side.
- Request validation.
- Rate limit.
- Quota.
- Retry.
- Redaction.
- Usage records.
- Abuse prevention.

### P16-T04 — Long-running queue

- Durable job.
- Webhook/polling.
- Idempotency.
- Cancellation.
- Dead-letter.
- Retention.

### P16-T05 — Teams

- Workspace.
- Roles.
- Shared glossary.
- Shared presets.
- Audit.
- Usage.
- Admin controls.

### P16-T06 — Billing

- Plan limits.
- Usage counters.
- Fail-safe.
- No surprise charge.
- Cost preview.
- Invoice metadata.

## Acceptance criteria

- Secrets never shipped to client.
- Tenant isolation.
- Quota tested.
- Audit.
- Data deletion.
- Security review.

---

# PHASE 17 — Advanced Features

Chỉ triển khai theo nhu cầu đã xác minh:

- Google Forms.
- OCR image translation.
- PDF document translation.
- Scheduling.
- Email delivery.
- Slack/Teams.
- Drive folder batch.
- Watch folders.
- Team templates.
- Firefox/Edge.
- Enterprise policy deployment.
- Admin audit.
- Offline translation provider nếu phù hợp.

Mỗi advanced feature phải có discovery, ADR, task breakdown và acceptance riêng. Không chèn trực tiếp vào core mà không cập nhật roadmap.

---

# PHẦN V — CHI TIẾT WORKFLOW

## 24. Workflow A — Copy links

1. User opens side panel.
2. Chooses current window/all windows/group.
3. Extension scans tabs.
4. Filters Workspace types.
5. User selects items.
6. Chooses output:
   - URL.
   - Title + URL.
   - Markdown.
7. Extension previews.
8. Copy/download.
9. Optional save session.

### Done when

- Output order equals browser order.
- Title toggle correct.
- Unicode correct.
- No OAuth.

---

## 25. Workflow B — Export selected sheets

1. Scan tabs.
2. Select spreadsheets.
3. Connect Google.
4. Resolve sheet list.
5. Select internal sheets.
6. Select PDF/XLSX/CSV.
7. Choose:
   - one combined file.
   - separate files.
8. Choose destination.
9. Review warnings.
10. Run persistent job.
11. Result Center returns links/artifacts.

### Done when

- Only selected sheets included.
- Temp files tracked and cleaned.
- Warnings for formulas referencing omitted sheets.
- Result order stable.

---

## 26. Workflow C — Translate Sheets rồi export

1. Select files/sheets.
2. Choose source auto-detect.
3. Choose target language(s).
4. Choose provider.
5. Choose glossary.
6. Choose layout mode.
7. Estimate.
8. Duplicate source.
9. Extract segments.
10. Protect tokens.
11. Translate.
12. Preview.
13. Write.
14. Optimize.
15. Export.
16. Result links.

### Done when

- Source unchanged.
- Formula unchanged.
- Placeholders unchanged.
- Warning visible.
- Output and export accessible.

---

## 27. Workflow D — Translate Docs tabs

1. Select Docs files.
2. Resolve tab tree.
3. Select tabs.
4. Duplicate.
5. Extract content/style map.
6. Translate.
7. Review.
8. Write from safe index order.
9. Verify structure.
10. Export.
11. Results.

---

## 28. Workflow E — Translate Slides

1. Select presentation.
2. Resolve slides.
3. Select slides/notes.
4. Duplicate.
5. Extract shape text.
6. Translate.
7. Write.
8. Detect overflow.
9. Apply layout mode.
10. Review warnings.
11. Export.
12. Results.

---

# PHẦN VI — QUALITY GATES

## 29. Per-task gate

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test -- <target>
```

## 30. Per-phase gate

```bash
pnpm check
pnpm build
pnpm test:e2e
git diff --check
git status --short
```

Nếu E2E thật cần credential, CI dùng mock; manual test được ghi evidence riêng.

---

## 31. Review checklist

- Scope đúng?
- Có overengineering?
- Có dependency không cần?
- Có state chỉ nằm memory?
- Có race condition?
- Có secret/log leak?
- Có API call N+1?
- Có retry vô hạn?
- Có cancellation?
- Có partial failure?
- Có accessibility?
- Có test negative?
- Có update docs?
- Có accurate user message?
- Có cleanup temp?
- Có source mutation?

---

# PHẦN VII — RỦI RO VÀ GIẢM THIỂU

## 32. OAuth verification

**Risk:** Scope nhạy cảm, review kéo dài.

**Mitigation:**

- Least privilege.
- `drive.file` + Picker khi phù hợp.
- Scope matrix.
- Separate dev/prod.
- Demo evidence.
- Không xin quyền trước khi feature cần.

---

## 33. Service worker sleep

**Risk:** Job mất state.

**Mitigation:**

- Persistent state transitions.
- Idempotency.
- Resume.
- Restart tests.
- No memory-only coordinator.

---

## 34. Export size limit

**Risk:** Drive `files.export` có giới hạn output.

**Mitigation:**

- Detect error.
- Explain.
- Alternative split export.
- No fake success.
- Track artifacts individually.

---

## 35. Selected sheet copy fidelity

**Risk:** Formula/chart/data source không đủ khi copy sang temp spreadsheet.

**Mitigation:**

- Explicit warning.
- Test fixtures.
- Full workbook option.
- Best-effort label.
- Preserve original.
- Never delete source.

---

## 36. Layout after translation

**Risk:** Text dài hơn, overflow.

**Mitigation:**

- Three layout modes.
- Warnings.
- Preview.
- Manual edit.
- No “100% perfect” claim.

---

## 37. Provider API keys

**Risk:** Key trong client có thể bị lấy.

**Mitigation:**

- Session-only default.
- Explicit warning.
- Backend proxy production.
- No logs.
- Revoke instructions.

---

## 38. API quota/rate limit

**Mitigation:**

- Concurrency caps.
- Batch requests.
- Backoff.
- Retry-After.
- User-visible actionable error.
- Resume.

---

# PHẦN VIII — QUY TẮC CODEX CỤ THỂ

## 39. Codex phải tự chủ nhưng không được vượt scope

Codex được phép:

- Đọc repo.
- Chạy tests.
- Tạo/sửa file thuộc task.
- Refactor nhỏ cần thiết.
- Cập nhật docs/state.
- Tạo commit local sau gate.

Codex không được tự:

- Push.
- Publish extension.
- Tạo tài khoản cloud.
- Mua dịch vụ.
- Đưa secret vào repo.
- Xóa dữ liệu người dùng.
- Đổi kiến trúc lớn không có ADR.
- Chuyển phase nếu phase gate fail.
- Bỏ qua test vì “không có thời gian”.

---

## 40. Khi gặp blocker

1. Ghi blocker vào `EXECUTION_STATE.md`.
2. Ghi risk/decision nếu cần.
3. Hoàn thành mọi phần không bị block.
4. Tạo fixture/mock để tiếp tục phần độc lập.
5. Không giả dữ liệu production là thật.
6. Báo đúng một câu hỏi cụ thể nếu bắt buộc cần người dùng.
7. Exact next action phải rõ.

Ví dụ blocker hợp lệ:

- Cần OAuth client ID.
- Cần user chọn provider.
- Cần test account.
- Cần Store listing URL.
- API chính thức không hỗ trợ option mong muốn.

---

## 41. Quy tắc research

Khi API/library có thể thay đổi:

- Kiểm tra official docs.
- Ưu tiên primary sources.
- Ghi link và ngày kiểm tra vào ADR/research note.
- Không dùng blog ngẫu nhiên làm nguồn duy nhất.
- Không pin version theo trí nhớ.
- Commit lockfile.

---

## 42. Quy tắc báo cáo cuối task

Codex trả lời ngắn:

```md
## Completed
- Pxx-Txx: ...

## Changed
- path: purpose

## Verified
- command: result

## State
- Current phase:
- Next task:
- Commit:

## Blockers
- None
```

Không paste code dài nếu code đã nằm trong repo.

---

# PHẦN IX — PROMPT DÀNH CHO CODEX CLI

## 43. Prompt khởi động

Copy toàn bộ prompt dưới đây vào Codex CLI từ repo root:

```text
Bạn là lead engineer chịu trách nhiệm xây dựng Chrome extension Workspace BatchFlow trong repository hiện tại.

Nguồn yêu cầu chính:
- ./WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md

Mục tiêu của phiên này:
1. Đọc tài liệu master.
2. Kiểm tra trạng thái repository và thay đổi hiện có.
3. Chỉ thực hiện PHASE 0: Repository Bootstrap và Codex Memory System.
4. Tạo đầy đủ AGENTS.md, PLANS.md và các file trạng thái trong docs/ đúng như tài liệu.
5. Chuyển roadmap thành task board có ID, dependency và status rõ ràng.
6. Không bắt đầu code extension ở Phase 1 trong phiên này.
7. Chạy verification của Phase 0.
8. Cập nhật EXECUTION_STATE.md với exact next action cho Phase 1.
9. Review diff.
10. Tạo local Git commit checkpoint nếu verification pass; không push.

Quy tắc bắt buộc:
- Không dựa vào lịch sử chat; repository files là nguồn sự thật.
- Không ghi secret.
- Không xóa hoặc ghi đè thay đổi người dùng không liên quan.
- Không làm nhiều phase cùng lúc.
- Mọi quyết định kiến trúc phải ghi DECISIONS.md hoặc ADR.
- Mọi task phải cập nhật TASKS.md và EXECUTION_STATE.md.
- Nếu gặp blocker, ghi blocker và hoàn thành phần không bị block.
- Trả lời cuối phiên theo format Completed / Changed / Verified / State / Blockers.
```

---

## 44. Prompt tiếp tục phase kế tiếp

```text
Tiếp tục dự án Workspace BatchFlow từ trạng thái đã lưu trong repository.

Trước khi sửa code:
1. Xác nhận repo root.
2. Chạy git status --short --branch.
3. Đọc AGENTS.md.
4. Đọc docs/EXECUTION_STATE.md.
5. Đọc docs/TASKS.md.
6. Đọc đúng section phase hiện tại trong WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md.
7. Đọc ADR liên quan.
8. Chạy baseline checks được ghi trong state.

Sau đó:
- Chọn đúng task READY tiếp theo.
- Mark IN_PROGRESS.
- Lập execution plan ngắn nếu task phức tạp.
- Implement chỉ task/phase hiện tại.
- Viết hoặc cập nhật tests.
- Chạy quality gates.
- Review diff.
- Cập nhật task/state/test matrix/session log.
- Commit local khi acceptance criteria pass.
- Không push.
- Dừng tại phase gate; không tự nhảy sang phase tiếp theo nếu phase hiện tại chưa pass.

Nếu context dài:
- Checkpoint state trước.
- Dùng /compact hoặc kết thúc phiên an toàn.
- Không để kiến thức quan trọng chỉ nằm trong chat.
```

---

## 45. Prompt phục hồi sau khi mất context

```text
Khôi phục công việc Workspace BatchFlow chỉ từ repository, không dựa vào trí nhớ hội thoại.

Hãy:
1. Chạy git status --short --branch và git log -5 --oneline.
2. Đọc AGENTS.md.
3. Đọc docs/EXECUTION_STATE.md.
4. Đọc docs/TASKS.md.
5. Đọc entry mới nhất trong docs/SESSION_LOG.md.
6. Đọc ADR được tham chiếu trong state.
7. Kiểm tra diff chưa commit.
8. Chạy verification tối thiểu được ghi trong state.
9. Tóm tắt current phase, current task, completed work, known failures và exact next action.
10. Tiếp tục đúng task IN_PROGRESS; nếu không có task IN_PROGRESS, chọn task READY đầu tiên có dependency đã DONE.

Không mở phase mới, không reset thay đổi và không sửa lịch sử Git nếu chưa có bằng chứng rõ.
```

---

## 46. Prompt review phase

```text
Review Phase hiện tại của Workspace BatchFlow trước khi qua phase gate.

Đọc AGENTS.md, EXECUTION_STATE.md, TASKS.md, TEST_MATRIX.md và acceptance criteria của phase trong master plan.

Thực hiện:
- Review toàn bộ diff của phase.
- Tìm bug, regression, race condition, state chỉ nằm trong memory, leak token/content, permission thừa, retry vô hạn, cleanup thiếu và accessibility issue.
- Chạy phase quality gates.
- Sửa các lỗi thuộc scope.
- Cập nhật tests và docs.
- Chỉ đánh dấu phase DONE khi có evidence.
- Ghi next phase task thành READY.
- Tạo checkpoint commit local; không push.
```

---

# PHẦN X — LỆNH GỢI Ý CHO NGƯỜI DÙNG

## 47. Khởi động Codex

```powershell
cd <duong-dan-repository>
codex
```

Trong Codex:

```text
/plan
```

Sau đó paste Prompt khởi động.

## 48. Khi thread dài

Trước tiên yêu cầu Codex:

```text
Checkpoint toàn bộ trạng thái hiện tại vào EXECUTION_STATE.md, TASKS.md và SESSION_LOG.md; chạy test tối thiểu và ghi exact next action.
```

Sau đó:

```text
/compact
```

Hoặc mở phiên mới và dùng Prompt phục hồi.

## 49. Kiểm tra trạng thái

```text
/status
```

## 50. Review

```text
/review
```

## 51. Resume thread

```text
/resume
```

Dù resume được, vẫn yêu cầu Codex đọc state files.

---

# PHẦN XI — NGUỒN THAM KHẢO KỸ THUẬT CHÍNH

Các URL dưới đây chỉ dùng làm điểm bắt đầu. Codex phải xác minh lại khi implement vì API và docs có thể thay đổi.

## Codex

- https://developers.openai.com/codex
- https://developers.openai.com/codex/guides/agents-md
- https://developers.openai.com/codex/learn/best-practices
- https://developers.openai.com/codex/prompting
- https://developers.openai.com/codex/memories
- https://developers.openai.com/codex/cli

## Chrome Extensions

- https://developer.chrome.com/docs/extensions/reference/api/sidePanel
- https://developer.chrome.com/docs/extensions/reference/api/identity
- https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle
- https://developer.chrome.com/docs/extensions/develop/migrate/to-service-workers

## Google Workspace APIs

- https://developers.google.com/workspace/drive/api/reference/rest/v3/files/copy
- https://developers.google.com/workspace/drive/api/reference/rest/v3/files/export
- https://developers.google.com/workspace/drive/api/guides/manage-downloads
- https://developers.google.com/workspace/sheets/api/guides/batchupdate
- https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.sheets/copyTo
- https://developers.google.com/workspace/docs/api/how-tos/tabs
- https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/batchUpdate
- https://developers.google.com/workspace/slides/api/guides/styling

## Framework

- https://wxt.dev/
- https://wxt.dev/guide/introduction
- https://wxt.dev/guide/essentials/config/manifest

---

# PHẦN XII — CHECKLIST TỔNG

## Core collector

- [ ] Scan current window.
- [ ] Scan all windows.
- [ ] Preserve order.
- [ ] Filter Workspace.
- [ ] Select tabs.
- [ ] Include/exclude title.
- [ ] Multiple output formats.
- [ ] Saved sessions.

## Google integration

- [ ] OAuth.
- [ ] Picker.
- [ ] Drive metadata.
- [ ] Sheets structure.
- [ ] Docs tabs.
- [ ] Slides structure.

## Export

- [ ] Full file.
- [ ] Single sheet.
- [ ] Selected sheets.
- [ ] Separate artifacts.
- [ ] PDF.
- [ ] XLSX.
- [ ] CSV/TSV.
- [ ] DOCX.
- [ ] PPTX.
- [ ] Temp cleanup.
- [ ] Result links.

## Translation

- [ ] Provider abstraction.
- [ ] Mock provider.
- [ ] Real provider.
- [ ] Segmentation.
- [ ] Protected tokens.
- [ ] Glossary.
- [ ] Preview.
- [ ] Manual edit.
- [ ] Retry.
- [ ] Estimate.

## Layout

- [ ] Sheets strict.
- [ ] Sheets balanced.
- [ ] Sheets fit.
- [ ] Docs style preservation.
- [ ] Docs RTL.
- [ ] Slides overflow.
- [ ] Slides modes.
- [ ] Warnings.

## Reliability

- [ ] Job state machine.
- [ ] IndexedDB.
- [ ] Resume.
- [ ] Crash recovery.
- [ ] Cancellation.
- [ ] Partial success.
- [ ] History.
- [ ] Presets.

## Security

- [ ] Least privilege.
- [ ] CSP.
- [ ] Secret redaction.
- [ ] CSV injection.
- [ ] Clear data.
- [ ] Revoke.
- [ ] Privacy.
- [ ] OAuth evidence.

## Release

- [ ] CI.
- [ ] Unit.
- [ ] Integration.
- [ ] E2E.
- [ ] Manual Google matrix.
- [ ] Accessibility.
- [ ] EN/VI.
- [ ] Store assets.
- [ ] Release build.
- [ ] Rollback.

---

# FINAL DIRECTIVE TO CODEX

Không đánh giá tiến độ bằng số lượng code đã viết. Đánh giá bằng:

- Requirement đã được chứng minh.
- Test đã chạy.
- State có thể phục hồi.
- Source file không bị phá.
- Quyền truy cập hợp lý.
- Người dùng hiểu điều gì sẽ xảy ra.
- Kết quả có thể review và retry.
- Một phiên Codex mới có thể tiếp tục mà không cần đọc lại toàn bộ chat.

Mỗi khi không chắc bước tiếp theo là gì, Codex phải đọc:

```text
AGENTS.md
docs/EXECUTION_STATE.md
docs/TASKS.md
WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md
```

và thực hiện `Exact next action` trong state.
