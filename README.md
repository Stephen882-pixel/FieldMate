# FieldMate

A sales app for field agents who sell farm products, with an AI assistant that answers with
interactive UI. It is a project for learning [A2UI](https://a2ui.org) (Agent-to-User Interface).

Build order: API (done) → web app (done) → agent tools → A2UI chat widget.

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
