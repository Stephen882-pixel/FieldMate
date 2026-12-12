# FieldMate

A sales app for field agents who sell farm products, with an AI assistant that answers with
interactive UI. It is a project for learning [A2UI](https://a2ui.org) (Agent-to-User Interface).

Build order: API (done) → web app (done) → agent tools (done) → chat (done) → A2UI
cards in the chat (done) → our own A2UI components (done) → polish.

Learning A2UI? Start with [docs/A2UI-NOTES.md](docs/A2UI-NOTES.md).

## Setup

You need Node 24+ and Docker.

```sh
npm install
cp .env.example .env       # then set JWT_SECRET
docker compose up -d --wait
npm run db:migrate
npm run db:seed            # replaces all data with the demo agent
npm run dev:api            # http://localhost:4000
npm run dev:web            # http://localhost:5173, in a second terminal
```

Demo login: `amina@fieldmate.test` / `fieldmate`

Checks: `npm test`, `npm run typecheck`, `npm run lint`

## Layout

- `apps/api`: Express, Sequelize and Postgres
- `apps/web`: the React PWA. It reads through the API, writes will go through the assistant
- `packages/shared`: the types both sides agree on
- `packages/catalog`: the components the assistant can put on a card

## API

Requests go routes → controllers → services → models. Services take the agent's id and validated
input and know nothing about HTTP, so the agent tools can call the same functions later.

Every endpoint except login needs an `Authorization: Bearer <token>` header and only sees the
signed-in agent's data. Amounts are whole shillings (KES), dates are `YYYY-MM-DD` in Nairobi time.

| Endpoint                               | Purpose                                          |
| -------------------------------------- | ------------------------------------------------ |
| `POST /api/auth/login`                 | Get a token and the agent's profile              |
| `GET /api/home`                        | This month's commission, counts, recent activity |
| `GET /api/leads?status&search&page`    | Leads who have not paid yet                      |
| `POST /api/leads`                      | Register a lead                                  |
| `GET /api/leads/:id`                   | One lead with its KYC status and payments        |
| `POST /api/leads/:id/kyc`              | Submit KYC                                       |
| `GET /api/customers?search&page`       | Leads who have paid                              |
| `GET /api/commissions?from&to&groupBy` | Totals per `day`, `week` or `month`              |
| `GET /api/commissions/detail?from&to`  | The sales behind one bar                         |
| `GET /api/tickets?status`              | Tickets and disputes                             |
| `POST /api/tickets`                    | Raise a support ticket                           |
| `GET /api/disputes/items`              | Recent sales and payouts that can be disputed    |
| `POST /api/disputes`                   | Raise a dispute                                  |
| `POST /api/uploads`                    | Upload an image (`file` field), returns its id   |
| `GET /api/conversations`               | The agent's chats, newest first                  |
| `POST /api/conversations`              | Start a chat                                     |
| `GET /api/conversations/:id/messages`  | What was said in a chat                          |
| `POST /api/chat/:id/messages`          | Send a message, the reply is streamed            |

## The assistant

`apps/api/src/agent` holds the agent loop. One user message goes like this:

1. `controllers/chat.ts` saves the message and loads the conversation so far.
2. `agent/loop.ts` sends it to DeepSeek with the list of tools.
3. If the model asks for a tool, `agent/tools.ts` checks the arguments and runs the matching
   service. The result goes back to the model, and step 2 repeats (six times at most).
4. When the model answers without calling a tool, the turn is over.

Tools get the agent's id from the login token. The model never chooses whose data it sees.

In the web app, `apps/web/src/chat` has the rest: `useChat.ts` holds the conversation, `stream.ts`
reads the reply as it arrives, and `ChatPanel.tsx` draws it. Quick actions on the home screen open the
chat with a message already sent.

To try it from a terminal, set `DEEPSEEK_API_KEY` in `.env`, restart the API, then:

```sh
API=http://localhost:4000/api
TOKEN=$(curl -s $API/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"amina@fieldmate.test","password":"fieldmate"}' | jq -r .token)
CHAT=$(curl -s -X POST $API/conversations -H "Authorization: Bearer $TOKEN" | jq .id)

curl -N $API/chat/$CHAT/messages -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"kind":"text","text":"How much did I earn in November?"}'
```

Run the last command again with another `text` to continue the same conversation.
