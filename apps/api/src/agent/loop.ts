import type { ChatStreamEvent } from '@fieldmate/shared';
import OpenAI from 'openai';
import type {
  ChatCompletionAssistantMessageParam,
  ChatCompletionMessageParam,
  ChatCompletionCreateParamsStreaming,
  ChatCompletionToolMessageParam,
} from 'openai/resources';
import { config } from '../config.ts';
import { HttpError } from '../errors.ts';
import { runTool, toolDefinitions, toolStatus } from './tools.ts';

const MAX_STEPS = 6;

type Turn = {
  agentId: number;
  /** The system prompt and the conversation so far, ending with the user's message. */
  messages: ChatCompletionMessageParam[];
  signal: AbortSignal;
  send: (event: ChatStreamEvent) => void;
  /** Stores the messages of one finished step. */
  save: (messages: ChatCompletionMessageParam[]) => Promise<void>;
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
export async function runTurn(client: OpenAI, { agentId, messages, signal, send, save }: Turn) {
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

    const stream = client.chat.completions.stream(request, { signal });
    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta.content;
      if (text) send({ type: 'text-delta', text });
    }
    const { content, tool_calls } = await stream.finalMessage();
    if (content) send({ type: 'text-done' });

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

    const results: ChatCompletionToolMessageParam[] = [];
    for (const call of calls) {
      send({ type: 'tool-status', text: toolStatus(call.function.name) });
      results.push({
        role: 'tool',
        tool_call_id: call.id,
        content: await runTool(agentId, call.function.name, call.function.arguments),
      });
    }

    // A tool call must never be stored without its result, so each step is saved as a whole.
    await save([reply, ...results]);
    if (calls.length === 0) return;
    messages = [...messages, reply, ...results];
  }
}
