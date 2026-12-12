import type { RendererState, StreamPart } from '@a2ui/agent';
import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';
import type { ChatPart, ChatStreamEvent } from '@fieldmate/shared';
import OpenAI from 'openai';
import type {
  ChatCompletionAssistantMessageParam,
  ChatCompletionCreateParamsStreaming,
  ChatCompletionMessageParam,
} from 'openai/resources';
import { config } from '../config.ts';
import { HttpError } from '../errors.ts';
import { runTool, toolDefinitions, toolStatus } from './tools.ts';
import { findMistake, ui } from './ui.ts';

const MAX_STEPS = 6;

/** One message, as the model sees it and as the user sees it. */
export type Entry = { payload: ChatCompletionMessageParam; display: ChatPart[] };

type Turn = {
  agentId: number;
  /** The system prompt and the conversation so far, ending with the user's message. */
  messages: ChatCompletionMessageParam[];
  /** The cards on the user's screen. New ones are checked against it and added to it. */
  cards: RendererState;
  /** The card whose button the user pressed, if this turn started with one. */
  pressedCard: string | undefined;
  signal: AbortSignal;
  send: (event: ChatStreamEvent) => void;
  /** Stores the messages of one finished step. */
  save: (entries: Entry[]) => Promise<void>;
  warn: (message: string) => void;
};

/** DeepSeek speaks the same protocol as OpenAI, so the OpenAI SDK works with another base URL. */
export function createClient() {
  if (!config.DEEPSEEK_API_KEY) {
    throw new HttpError(503, 'The assistant is not set up yet: DEEPSEEK_API_KEY is missing');
  }
  return new OpenAI({ apiKey: config.DEEPSEEK_API_KEY, baseURL: config.DEEPSEEK_BASE_URL });
}

/**
 * The agent loop. Ask the model, run the tools it picks, give it the results and ask again,
 * until it answers without calling a tool.
 */
export async function runTurn(client: OpenAI, turn: Turn) {
  const { agentId, cards, signal, send, save, warn } = turn;
  let { messages, pressedCard } = turn;
  let rejections = 0;

  for (let step = 1; step <= MAX_STEPS; step++) {
    const request = {
      model: config.DEEPSEEK_MODEL,
      messages,
      stream: true,
      tools: toolDefinitions,
      // On the last step the model must answer with what it has.
      tool_choice: step === MAX_STEPS ? 'none' : 'auto',
      // DeepSeek's own option: answer right away instead of writing out its reasoning first.
      thinking: { type: 'disabled' },
    } as ChatCompletionCreateParamsStreaming;

    const cardsBefore = cards.surfaceIds;
    const screen = new Screen(send);
    // Splits the reply into text and checked A2UI messages while it is being written.
    const reader = ui.openStream({ state: cards, afterRejectedBlock: 'continue' });

    const stream = client.chat.completions.stream(request, { signal });
    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta.content;
      if (text) screen.show(reader.feed(text));
    }
    screen.show(reader.close());
    screen.endText();
    for (const surfaceId of screen.drawnOn) {
      const card = cards.getSurface(surfaceId);
      if (card) screen.rejected ??= findMistake(card);
    }

    const { content, tool_calls } = await stream.finalMessage();
    const calls = tool_calls?.filter((call) => call.type === 'function') ?? [];
    const reply: ChatCompletionAssistantMessageParam = {
      role: 'assistant',
      content,
      ...(calls.length > 0 && {
        tool_calls: calls.map(({ id, function: { name, arguments: args } }) => ({
          id,
          type: 'function',
          function: { name, arguments: args },
        })),
      }),
    };

    const hidden: ChatCompletionMessageParam[] = [];
    for (const call of calls) {
      send({ type: 'tool-status', text: toolStatus(call.function.name) });
      const result = await runTool(agentId, call.function.name, call.function.arguments);
      hidden.push({ role: 'tool', tool_call_id: call.id, content: result.content });
      if (result.saved && pressedCard) {
        // Decided here and not by the model, so a form can never be submitted twice.
        screen.add({ type: 'surface-done', surfaceId: pressedCard });
        pressedCard = undefined;
      }
    }

    if (screen.rejected) {
      warn(`Rejected a card: ${screen.rejected}`);
      // Part of the card may already be on screen. Take it away before the model tries again.
      for (const surfaceId of cards.surfaceIds.filter((id) => !cardsBefore.includes(id))) {
        const message: AgentToRendererMessage = { version: '1.0', deleteSurface: { surfaceId } };
        cards.apply(message);
        screen.add({ type: 'a2ui', message });
      }
      rejections++;
      hidden.push({
        role: 'user',
        content:
          rejections === 1
            ? `[ui_error] ${screen.rejected} The user did not get it. Send the same <a2ui> block again without the mistake: a new card again as a new card, an update again as an update. Do not repeat your text.`
            : '[ui_error] That card was wrong too. Help the user in plain text instead, without mentioning the card.',
      });
    }

    // A tool call must never be stored without its result, so each step is saved as a whole.
    await save([
      { payload: reply, display: screen.parts },
      ...hidden.map((payload) => ({ payload, display: [] })),
    ]);
    if (hidden.length === 0) return;
    messages = [...messages, reply, ...hidden];
  }
}

/** Sends the parts of a reply to the user, and remembers them for when the chat is reopened. */
class Screen {
  readonly parts: ChatPart[] = [];
  /** The cards this reply created or changed. */
  readonly drawnOn = new Set<string>();
  /** Why a card was rejected, if one was. */
  rejected: string | undefined;
  private openText: { type: 'text'; text: string } | undefined;
  private readonly send: (event: ChatStreamEvent) => void;

  constructor(send: (event: ChatStreamEvent) => void) {
    this.send = send;
  }

  show(parts: StreamPart[]) {
    for (const part of parts) {
      if (part.type === 'text') this.addText(part.text);
      else if (part.type === 'error') this.rejected ??= part.error.message;
      else
        for (const message of part.a2ui) {
          this.add({ type: 'a2ui', message });
          for (const body of Object.values(message)) {
            if (body?.surfaceId) this.drawnOn.add(body.surfaceId);
          }
        }
    }
  }

  add(part: Exclude<ChatPart, { type: 'text' }>) {
    this.endText();
    this.parts.push(part);
    this.send(part);
  }

  endText() {
    if (this.openText) this.send({ type: 'text-done' });
    this.openText = undefined;
  }

  private addText(text: string) {
    if (!this.openText) {
      this.openText = { type: 'text', text: '' };
      this.parts.push(this.openText);
    }
    this.openText.text += text;
    this.send({ type: 'text-delta', text });
  }
}
