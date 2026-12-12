# A2UI notes

What each A2UI idea means, why it exists, and where this project uses it. New ideas are added here
the first time we use them.

## The problem it solves

A chat assistant answers with text. That is a poor way to collect five form fields or show a chart.
Letting the model write HTML or React would fix that, but then you are running code you have never
seen.

With A2UI the agent sends **data that describes a UI**, not code. The app owns a fixed set of
components and draws only those. So the agent decides _what_ to show, and the app decides _how_ it
looks and what is possible at all.

## 1. Versions and packages

We use protocol **v1.0**, the version a2ui.org calls current. All three packages support it.

| Package          | Installed | Used for                                                           |
| ---------------- | --------- | ------------------------------------------------------------------ |
| `@a2ui/web_core` | 0.18      | Message types, the basic catalog, and the `MessageProcessor`       |
| `@a2ui/react`    | 0.17      | `A2uiSurface`, which draws a surface in React                      |
| `@a2ui/agent`    | 0.4       | On the server: teaching the model A2UI and checking what it writes |

```ts
// Server: apps/api/src/agent/ui.ts and loop.ts
import { A2uiGenerator, CatalogConfig, ExpressFormatFactory } from '@a2ui/agent';
import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';

// Browser: apps/web/src/chat/cards.ts and ChatPanel.tsx
import { A2uiSurface, MarkdownComponentContext } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';

// Our own catalog: packages/catalog/src/index.ts and apps/web/src/chat/ownComponents.tsx
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { createComponentImplementation } from '@a2ui/react';
```

## 2. The building blocks

To see these for yourself, ask the assistant to "Register a new lead" with the browser's network tab
open, and read the reply of the `messages` request. Every line with `"type":"a2ui"` holds one A2UI
message.

### Surface

One independent piece of UI with its own id, components and data. In the chat, each card the
assistant shows is a surface. `createSurface` opens one and says which catalog it uses.

### Catalog

The list of components the agent may use, with their properties. It is the contract between the two
sides: the server checks messages against it, and the browser has a real component for each entry.
The **basic catalog** comes with A2UI: Text, Card, Row, Column, Button, TextField, ChoicePicker and
so on. We use part of it and add our own components, see section 5.

### Components are a flat list

```json
{ "id": "root", "component": "Card", "child": "form" },
{ "id": "form", "component": "Column", "children": ["title", "name"] }
```

Components point to each other by id instead of nesting, and the one called `root` is drawn first.
A flat list is easier for a model to write, can be sent in pieces, and lets you replace one
component by sending its id again.

### Data model and binding

Each surface has its own JSON data, separate from its components. A component reads a value with a
path:

```json
"value": { "@path": "/lead/fullName" }
```

It works in both directions: typing in the field updates `/lead/fullName`, and changing
`/lead/fullName` updates the field. No message is sent while the user types.

### Changing a surface

- `updateDataModel` changes only data. If you type "make it a water tank" while the form is open, the
  assistant sends just this, and what you had filled in stays. It is small, and the layout stays as
  it is, so prefer it.
- `updateComponents` adds or replaces components. A streamed card arrives as `createSurface` followed
  by several of these, which is why it grows on screen.
- `deleteSurface` removes the card. The assistant does this when you press Cancel.

### Action

A button names an event and the data to send with it:

```json
"action": { "event": { "name": "register_lead", "context": { "lead": { "@path": "/lead" } } } }
```

On a click, the browser fills in the context from the data model and sends an `action` message. The
server decides what happens. The context comes from the browser, so the server must check it like
any other input.

### Checks

Rules that run in the browser without asking the server. The form's main button has a `required` check
for each field, so it stays off until they are filled in. Checks can sit on the fields too, but then
A2UI shows every error before the user has typed anything.

### Styling

The agent can't choose colours or sizes. A2UI components read CSS variables such as
`--a2ui-color-primary`, which we set once in `apps/web/src/styles.css`.

### Template

A list shows the same row for every item in the data. The card holds one row component and a path to
the items, and the paths inside the row are relative to its item.

## 3. How the model writes A2UI

`apps/api/src/agent/ui.ts` sets this up, and `loop.ts` uses it.

1. **Teaching.** `A2uiGenerator` turns the catalog into instructions (`promptSnippet`) that we add to
   the system prompt. That is about 5,000 tokens, which DeepSeek caches after the first message. Our
   own rules on when to show a card are in `prompt.ts`.
2. **Writing.** The model mixes normal text with blocks in **A2UI Express**, a short notation that
   takes about half the characters of the JSON:

   ```
   <a2ui>
   surface("commission-period")
   $/form/from = ""
   root = Card(Column([fromField, showButton]))
   fromField = DateTimeInput($/form/from, true, false, _, _, "From date")
   showButton = Button(Text("Show"), "primary", Event("show_commission", {from: $/form/from}))
   </a2ui>
   ```

3. **Checking.** `openStream` reads the reply as it arrives, separates text from cards, turns Express
   into JSON messages, and rejects anything that does not fit the catalog or the cards on screen.

### The server's copy of the screen

An update only makes sense for a card that exists, so the server needs to know what the user sees. A
`RendererState` is that copy. We rebuild it for every message by replaying the saved A2UI messages
(`getCards` in `services/conversations.ts`). The browser does the same replay when the chat is
reopened.

### A smaller catalog

We leave out images, video, audio and links. An image is loaded from whatever address the model
writes, and that address could carry customer data. What isn't in the catalog can't be used, however
the model is talked into it.

### When a card is wrong

The browser may already show half of it. The server deletes that card, tells the model what was wrong
and lets it try once more. If that fails too, it asks for plain text.

Some mistakes get past the SDK, because the card is valid A2UI and still no use to anyone.
`findMistake` in `ui.ts` looks for these:

- a value that points at data that isn't there, which shows as "Phone:" with nothing after it
- an amount that isn't a number, or a status we don't know
- inputs without a button, since inputs never send anything by themselves
- a large total that is not the sum of the bars below it

### Examples teach better than rules

`examples.ts` holds complete cards for the model to copy. It copies them faithfully, mistakes
included: one invalid check in the KYC example broke every KYC form. So a test draws every example.

## 4. From a button press to a reply

1. `Cards` in `apps/web/src/chat/cards.ts` gets the action and adds what the user has filled in.
2. It goes to the same endpoint as typed text, as `{ kind: "action", ... }`.
3. The server turns it into a message the model can read: `[ui_action] {...}`.
4. The agent loop runs as usual.

Typed text takes the same road. If a form is half filled in, its data goes along as `[ui_state]`, so
"register it" works too.

**A form can't be submitted twice.** When a button leads to a successful save, the server marks the
card as done (`surface-done`), the browser locks it, and the server refuses further presses. This is
our own addition, not part of A2UI, and it does not depend on the model getting it right.

## 5. Our own components

| Component      | Shows                                               | Why it isn't a basic component                       |
| -------------- | --------------------------------------------------- | ---------------------------------------------------- |
| `MoneyText`    | `18450` as KES 18,450                               | The model passes a number, so we can check it        |
| `StatusBadge`  | `kyc_pending` as a coloured label                   | The app decides on wording and colour, not the model |
| `BarChart`     | Commissions per period, and lets the user tap a bar | There is no chart in the basic catalog               |
| `PhotoCapture` | A button that takes and uploads a photo             | The basic catalog can't upload anything              |

### One definition, two uses

`packages/catalog` says what a component is: its name, and a Zod schema for its properties.

- **The API** turns it into instructions for the model. The descriptions in the schema end up in the
  prompt word for word, so they are written for the model. It also checks cards against it.
- **The web app** attaches a React component to it in `ownComponents.tsx`. Forgetting one is a type
  error, so the two sides can't drift apart.

To add a component, add it to `components` in the catalog, then to `ownComponents`. If the model
should know when to use it, add a line to `prompt.ts` or an example.

### Values and setters

A property declared as `DynamicNumber`, `DynamicString` and so on can be a fixed value or a path.
`createComponentImplementation` resolves it first, so the React component just gets a number. It also
gets a setter, like `setValue`, that writes to the card's data model.

`PhotoCapture` shows why that is useful. The photo goes straight from the browser to
`POST /api/uploads`, and only the returned id goes into the data model. The model never sees the
photo. It gets `idFrontFileId: 31` when the user presses the button.

`BarChart` uses both directions. A tap first stores the bar with `setSelected`, then runs the
action, whose context reads that same path. That is how an action can say which bar was tapped.

### Extending a catalog

`basicCatalog.derive(...)` makes a new catalog from parts of another one plus your own components. It
has its own id, and every card names the catalog it uses. Migration `004` renamed the catalog in
cards that were saved before ours existed.

## Where the docs and the packages disagree

We follow the packages.

- Names changed in v1.0. Bindings are `@path` and function calls are `@call`. Many examples online
  still show the older `path` and `call`.
- The types say prompt examples are "keyed by name". They are keyed by catalog id, and any other key is
  ignored without a warning.
- `required` accepts a checkbox that is not ticked, because `false` is a value. Use `and` with the
  checkbox and `true`.
- The `@a2ui/react` README shows a `checks` property on components. In v1.0 it is `@checks`.
- `Text` only has the variants `body` and `caption`. Headings are written as Markdown (`### Title`),
  which needs a `MarkdownContext` around the surface.
- Component ids must be plain identifiers: `clear_label` works, `clear-label` is rejected.
