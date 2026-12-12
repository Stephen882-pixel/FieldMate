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
// Server
import { validatePayload } from '@a2ui/agent';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import { ActionMessageSchema, type AgentToRendererMessage } from '@a2ui/web_core/v1_0';

// Browser
import { A2uiSurface, MarkdownContext } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
```

## 2. The trial run

Log in, then open http://localhost:5173/a2ui. The server sends a form, you press a button, and the
server changes the form. The page lists every message, so you can open each one and read it.

There is no model involved. The card is hard-coded in `apps/api/src/controllers/a2ui-trial.ts` and
drawn by `apps/web/src/pages/A2uiTrial.tsx`.

### Surface

One independent piece of UI with its own id, components and data. In the chat, each card the
assistant shows will be a surface. `createSurface` opens one and says which catalog it uses.

### Catalog

The list of components the agent may use, with their properties. It is the contract between the two
sides: the server checks messages against it, and the browser has a real component for each entry.
The **basic catalog** comes with A2UI: Text, Card, Row, Column, Button, TextField, ChoicePicker and
so on. Later we add our own with `BarChart`, `PhotoCapture` and others.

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

- `updateDataModel` changes only data. The **Clear** button uses it to empty the form. Prefer this
  one: it is small, and the layout stays as it is.
- `updateComponents` adds or replaces components. **Register lead** uses it to turn the form into a
  receipt.

### Action

A button names an event and the data to send with it:

```json
"action": { "event": { "name": "register_lead", "context": { "lead": { "@path": "/lead" } } } }
```

On a click, the browser fills in the context from the data model and sends an `action` message. The
server decides what happens. The context comes from the browser, so the server must check it like
any other input.

### Checks

Rules that run in the browser without asking the server. **Register lead** has a `required` check on
the name, so it stays off until there is one.

### Styling

The agent can't choose colours or sizes. A2UI components read CSS variables such as
`--a2ui-color-primary`, which we set once in `apps/web/src/styles.css`.

## 3. How the model will write A2UI

Not used in the app yet, but tried out: DeepSeek wrote three valid surfaces out of three.

1. `A2uiGenerator` turns the catalog into instructions, which we add to the system prompt. For the
   basic catalog that is about 5,000 tokens. DeepSeek caches them after the first message.
2. The model mixes normal text with blocks in **A2UI Express**, a short notation that takes about
   half the characters of the JSON:

   ```
   <a2ui>
   surface("commission-period")
   $/form/from = ""
   root = Card(Column([fromField, showButton]))
   fromField = DateTimeInput($/form/from, true, false, _, _, "From date")
   showButton = Button(Text("Show"), "primary", Event("show_commission", {from: $/form/from}))
   </a2ui>
   ```

3. The SDK reads the reply as it streams, separates text from UI, turns Express into the JSON
   messages above, and rejects anything that does not fit the catalog.

## Where the docs and the packages disagree

We follow the packages.

- Names changed in v1.0. Bindings are `@path` and function calls are `@call`. Many examples online
  still show the older `path` and `call`.
- The `@a2ui/react` README shows a `checks` property on components. In v1.0 it is `@checks`.
- `Text` only has the variants `body` and `caption`. Headings are written as Markdown (`### Title`),
  which needs a `MarkdownContext` around the surface.
- Component ids must be plain identifiers: `clear_label` works, `clear-label` is rejected.
