# Build FieldMate: an A2UI-powered assistant for field sales agents

## 1. What we are building and why

FieldMate is a mobile-first Progressive Web App for field sales agents who sell farm products (solar water pumps, water tanks, drip irrigation kits). An agent can register leads, do KYC on a lead, see their leads and customers (a customer is a lead who has paid), check commissions over different time ranges, and raise support tickets or disputes.

The app has normal screens, plus a floating chat button that opens an AI assistant. The assistant can do everything the app does. Instead of answering only in text, it shows interactive UI inside the chat, such as forms, lists, chips, date pickers and charts, using Google's A2UI (Agent-to-User Interface) protocol.

This is a learning project. The main goal is to learn A2UI well: catalogs, surfaces, data binding, actions, and custom components. Write code that teaches. Keep it clean, explicit and well commented where A2UI concepts appear, and keep a running `docs/A2UI-NOTES.md` that explains each A2UI concept the moment we first use it, with a pointer to the file that uses it.

## 2. Fixed technology choices

- Language: TypeScript everywhere (strict mode).
- Backend: Node.js (current LTS) + Express.js.
- Database: PostgreSQL with Sequelize as the ORM (TypeScript models, migrations and seeders; no `sync({ force })` outside tests).
- Frontend: React + Vite, built as a PWA (`vite-plugin-pwa`: manifest, service worker, installable, app shell cached offline).
- LLM: DeepSeek through its OpenAI-compatible API. Use the official `openai` npm SDK with `baseURL: https://api.deepseek.com`. Read the API key from `DEEPSEEK_API_KEY` and the model from `DEEPSEEK_MODEL`. Check https://api-docs.deepseek.com for the current model name to use as the default. Tool calling must work with the chosen model.
- A2UI packages (npm, scope `@a2ui`):
  - `@a2ui/agent`: the A2UI Agent SDK for TypeScript/Node (server side).
  - `@a2ui/web_core`: protocol messages, state, MessageProcessor, basic catalog.
  - `@a2ui/react`: the React renderer (`A2uiSurface`).
  - Use `@a2ui/web_core` 0.10.2 or newer (older versions had an `openUrl` `javascript:` security bug).
- Tooling: npm workspaces monorepo, ESLint + Prettier, Vitest for tests, Docker Compose for Postgres (and optionally the API).

### Phase 0 rule: verify before you build

A2UI is new and moving fast. Do not code A2UI APIs from memory. Before writing any A2UI code:
1. Install the three `@a2ui` packages and read their READMEs and type definitions in `node_modules`.
2. Read https://a2ui.org (quickstart, concepts, client setup, defining your own catalog, agent SDK) for the current protocol version.
3. Write `docs/A2UI-NOTES.md` section 1, covering which protocol version we target (prefer the newest version that both `@a2ui/agent` and `@a2ui/react` support), the exact imports, and how the agent SDK teaches the model a catalog and parses its output (A2UI Express or JSON).
4. Build a tiny spike: one hard-coded surface sent from Express and rendered by React. Then one action sent back. Only after this works, build the real thing.

If a package is missing a capability we need, tell me, then fall back as described in section 5.

## 3. Repository layout

```
fieldmate/
  apps/
    api/            Express + Sequelize + agent
    web/            React PWA
  packages/
    shared/         shared TypeScript types (API DTOs, chat event types)
    catalog/        the FieldMate A2UI catalog definition (single source of truth)
  docs/
    A2UI-NOTES.md
    ARCHITECTURE.md
  docker-compose.yml
  .env.example
  README.md
```

`packages/catalog` holds the catalog definition: components, properties and schemas. The API uses it to teach and validate the model, and the web app implements each component in React. The two sides must never drift.

## 4. Three kinds of content in the chat (core design rule)

Keep these three clearly separate in code and in the docs:

1. **Agent text**: ordinary conversational replies, streamed token by token and rendered as Markdown. Use it for explanations, confirmations and small talk. Not every reply needs UI.
2. **Agent-generated A2UI surfaces**: interactive UI the model decides to show (forms, lists, pickers, charts). The model composes these from the catalog at runtime. They are not hand-coded per screen.
3. **App-owned UI**: normal React code that is not agent content. This covers the chat shell (header, message list, composer), the quick-action chips above the composer, typing and tool-status indicators, error and offline banners, and all the normal app screens (home, bottom navigation).

The user must always be able to type freely in the composer, at any time, even while a surface is showing. Typed text and surface actions are both just inputs to the same conversation. Examples: the user fills half of the new-lead form and then types "actually make the product a water tank". The user types "show commissions for October" instead of using the chips. The user ignores a surface entirely and asks something else. The agent must handle all of these naturally, and it can update an existing surface's data model instead of drawing a new one.

## 5. A2UI architecture

### Catalogs
- Use the A2UI **basic catalog** (Text, Row, Column, List, Card, Tabs, Modal, Divider, Button, TextField, CheckBox, ChoicePicker, DateTimeInput, Slider, Image, Icon and so on: confirm the current list).
- Add a **custom FieldMate catalog** that extends it, to learn custom components:
  - `BarChart`: labelled bars with values (commission breakdowns).
  - `PhotoCapture`: camera or file capture for KYC ID photos. It uploads to `POST /api/uploads` and binds the returned file id into the data model.
  - `StatusBadge`: lead status pill (New, KYC pending, KYC done, Customer).
  - `MoneyText`: an amount shown with a catalog function such as `formatCurrency` (KES).
- Register both catalogs with the agent SDK (server) and the renderer (client). Advertise the catalog id when creating surfaces.

### How the model produces UI
- Preferred: use `@a2ui/agent` as intended. It generates the system-prompt skill that teaches the model the catalog, then parses and validates the model's output (A2UI Express or JSON) into A2UI messages (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`), checked against the catalog before sending.
- Fallback, only if the SDK can't work with DeepSeek's output: expose a `render_ui` tool whose argument is A2UI JSON. Validate it server-side with `@a2ui/web_core` schemas. On a validation error, return the error to the model and let it retry once. Then fall back to plain text.
- Domain tools (section 7) fetch and change data. The model then shows the results via A2UI. Keep data and presentation separate: tools return JSON, never UI.
- Prefer `updateDataModel` over redrawing when only values change (for example, switching the commission period). Use `deleteSurface` or mark a surface completed after it's submitted, so old forms can't be submitted twice.

### Transport
- `POST /api/chat/:conversationId/messages` accepts either `{ kind: "text", text }` or `{ kind: "action", surfaceId, name, context, dataModel }` and responds with **Server-Sent Events**.
- SSE event types (define them in `packages/shared`): `text-delta`, `text-done`, `a2ui` (one A2UI message), `tool-status` (for example "Fetching your leads…"), `error`, `done`.
- On the client, one `MessageProcessor` per conversation applies `a2ui` events. Each surface renders in the thread at the position where it arrived, with `A2uiSurface`.
- Client actions from surfaces go back through the same endpoint. On the server, turn an action into a conversation turn the model can understand (for example a structured `[ui_action]` message containing the name, context and submitted data model), then continue the agent loop.

### Persistence of chat
Store every turn: user text, user actions, agent text, and the A2UI messages the agent emitted. Reopening the chat must replay history and rebuild surfaces by re-applying the stored A2UI messages. Completed surfaces render read-only.

## 6. Agent loop (apps/api/src/agent)

- Build the system prompt from: the FieldMate role and rules, the A2UI skill generated from our catalogs, today's date (Africa/Nairobi time zone), and the signed-in agent's name.
- Loop: call DeepSeek with streaming and tools, then run any tool calls, feed the results back, and repeat until the model gives a final answer. Cap it at about 6 iterations per turn.
- Stream text deltas to SSE as they arrive. Parse A2UI from the stream incrementally if the SDK supports it, otherwise at the end of the turn.
- Guidance for the model, written into the prompt:
  - Use text for answers and confirmations. Use a surface when the user needs to enter structured data, pick from options, choose dates, or scan a list or chart.
  - Don't ask for information one question at a time when a single form would do.
  - After a successful write (lead created, KYC submitted, ticket raised), reply briefly in text and show a small receipt card.
  - Never invent data. Only show what tools returned.
- Security: the signed-in agent's id comes from the JWT on the request, never from the model. Every tool is scoped to that agent. Validate all tool arguments with Zod. The model can't read or change another agent's data.

## 7. Domain tools (server functions the model can call)

- `create_lead(fullName, phone, ward, county, productInterest)`
- `list_leads(status?, search?, page?)` and `list_customers(search?, page?)`
- `get_lead(leadId)`
- `submit_kyc(leadId, idType, idNumber, dateOfBirth, idFrontFileId, idBackFileId, consent)`
- `get_commissions(from, to, groupBy: "day" | "week" | "month")`, which returns the total, pending amount and buckets. Support "last 7 days", "week by week", "month by month" and a custom range.
- `get_commission_detail(bucketStart, bucketEnd)`, which returns the sales behind one bar.
- `list_recent_items_for_dispute()`, which returns recent sales and payouts to pick from.
- `raise_ticket(category, subject, description)` and `raise_dispute(relatedType, relatedId, description)`
- `list_my_tickets(status?)`

## 8. Data model (Sequelize, with migrations and seeders)

- `Agent`: id, name, phone, email, passwordHash, region.
- `Lead`: id, agentId, fullName, phone, ward, county, productInterest, status (new, kyc_pending, kyc_done, customer), timestamps.
- `KycRecord`: id, leadId, idType, idNumber, dateOfBirth, idFrontFileId, idBackFileId, consent, status, verifiedAt.
- `Payment`: id, leadId, amount, method (M-Pesa etc.), paidAt. A lead's first payment makes it a customer.
- `Commission`: id, agentId, paymentId, amount, status (pending, approved, paid), earnedAt.
- `Ticket`: id, agentId, type (ticket, dispute), category, relatedType, relatedId, description, status, reference (T-xxx or D-xxx).
- `Upload`: id, agentId, path, mimeType, size.
- `Conversation`: id, agentId, title, timestamps.
- `ChatEvent`: id, conversationId, seq, role (user, agent, system), kind (text, action, a2ui, tool), payload JSONB, createdAt.

Seed one demo agent (Amina Otieno) with about 24 leads across Kenyan counties, 9 customers, payments and commissions spread over the last four months, and a couple of tickets. Use KES amounts and +254 phone numbers.

## 9. REST API for the normal screens

Auth: `POST /api/auth/login` returns a JWT. Then endpoints for the home summary, leads (list and detail), customers, commissions (summary and breakdown), tickets, uploads, and conversations (list, create, history). Structure the code in layers: routes → controllers → services → models. Services are shared by REST controllers and agent tools, so business logic lives in one place. Use Zod validation, central error handling, `helmet`, CORS for the web origin, rate limiting on `/api/chat`, and structured logging (pino).

## 10. Frontend PWA (apps/web)

Follow this design: a 390 px-wide phone layout, scaling to larger screens.

- Look: background #F4F5F1, cards white with border #E2E5DF, ink #15211B, muted #5B6660, primary green #1F7A4D (tint #E6F2EB), warning amber text #7A4A08 on #FBF0DD. Fonts: Inter for body, Space Grotesk for headings and numbers. Radius 14–20 px, touch targets at least 44 px, no emoji, line icons.
- **Home screen**: greeting with avatar, a green commission card (this month's total, a sales/pending line, Breakdown button), three stat tiles (Leads, Customers, KYC pending), a 2×2 grid of quick actions (Register lead, Do KYC, Raise ticket, Raise dispute), recent activity, and a bottom nav (Home, Leads, Earnings, Profile).
- **Floating "Ask FieldMate" button**: dark pill bottom-right, above the nav. It opens the chat as a full-height sheet on mobile and a side panel on desktop.
- **Chat**: header (back, assistant avatar, "AI assistant · online"), message thread (user bubbles in green on the right, agent text bubbles in white on the left, surfaces as full-width white cards), quick-action chips above the composer (app-owned; tapping one sends a text message such as "Register a new lead"), and a composer with a text input and send button.
- Quick actions on the home screen open the chat with that request already sent. The normal screens (leads list, commissions) also exist as regular React pages that use the REST API, so I can compare app-owned UI with agent-generated UI.
- Style the A2UI basic components to match the design through the renderer's theming or overrides. Don't fork the renderer.
- PWA: manifest with name, icons and theme colour #1F7A4D; cache the app shell; show an offline banner, and disable the composer with a clear message when offline.
- State: TanStack Query for REST data, and a small chat store for the SSE stream and MessageProcessor.

### Surfaces the agent should be able to produce (examples, not hard-coded)

- **new_lead**: name, phone and ward fields, a ChoicePicker for the product, Cancel and Register buttons.
- **my_leads**: Tabs (Leads | Customers), a search field, a list of rows with StatusBadge, and per-row buttons (Start KYC or View), plus "Show more".
- **kyc**: a ChoicePicker for ID type, ID number, a DateTimeInput for date of birth, two PhotoCaptures (front and back), a consent CheckBox, and a Continue button.
- **commissions**: a ChoicePicker for the period (Last 7 days, Week by week, Month by month, Custom range), two DateTimeInputs that show only for a custom range, a MoneyText total with the pending amount, and a BarChart. Changing the period sends an action, and the agent answers with `updateDataModel` only.
- **raise_issue**: Ticket | Dispute switch, a "related to" picker, a long-text field, and a Submit button. Then **issue_receipt**: a small confirmation card with the reference number.

## 11. Testing

- Unit tests for services and tools (Vitest, with a test Postgres via Docker).
- Catalog tests: sample surfaces for each example above must validate against the catalog. An invalid surface must be rejected with a clear error.
- An agent-loop test with a mocked DeepSeek client, including one turn that calls a tool and emits a surface, and one turn where an action comes back.
- A frontend test that feeds recorded SSE events to the chat and checks that text and surfaces render in order.

## 12. Build order (stop after each phase, summarise what was built and what A2UI concept it taught, then wait for me)

1. Phase 0: monorepo scaffold, Docker Postgres, env handling, A2UI verification and spike (section 2).
2. Phase 1: Sequelize models, migrations, seeders, auth, REST API, and services.
3. Phase 2: PWA shell, home screen, bottom nav, normal leads and commissions pages, floating chat button and chat UI with text-only streaming from DeepSeek.
4. Phase 3: the FieldMate catalog (basic + custom), agent SDK integration, A2UI surfaces streaming into the chat, and actions back to the agent.
5. Phase 4: all domain tools and the example surfaces end to end, chat persistence and replay, surface completion.
6. Phase 5: PWA polish (offline, install), security pass, tests, README with setup steps.

## 13. Working agreement

- Ask me before changing any of the fixed technology choices.
- Never commit secrets. Provide `.env.example` with `DATABASE_URL`, `JWT_SECRET`, `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `WEB_ORIGIN`, `UPLOAD_DIR`.
- Keep `docs/A2UI-NOTES.md` up to date. I'm learning, so explain the why, not just the what.
- When docs and package code disagree, trust the installed package's types and tell me about the difference.
