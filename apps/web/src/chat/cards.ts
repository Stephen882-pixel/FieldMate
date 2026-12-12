// The cards of one conversation. This file pulls in A2UI, which is large, so it is only loaded
// when the chat is used.
import type { ReactCatalogComponent } from '@a2ui/react';
import { MessageProcessor } from '@a2ui/web_core';
import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';
import { createCatalog } from '@fieldmate/catalog';
import type { CardData, ChatInput } from '@fieldmate/shared';
import { ownComponents } from './ownComponents.tsx';

const catalog = createCatalog<ReactCatalogComponent>(ownComponents);

export class Cards {
  private readonly processor: MessageProcessor<ReactCatalogComponent>;
  /** Each card's data as the assistant last left it, to tell what the user has changed. */
  private readonly known = new Map<string, string>();

  /** `onAction` runs when the user presses a button that talks to the assistant. */
  constructor(onAction: (input: ChatInput) => void) {
    this.processor = new MessageProcessor<ReactCatalogComponent>(
      [catalog],
      ({ name, surfaceId, context }) =>
        onAction({ kind: 'action', name, context, ...this.changes(surfaceId) }),
    );
  }

  apply(message: AgentToRendererMessage) {
    const surfaceId = Object.values(message).find((value) => value?.surfaceId)?.surfaceId;
    const edited = surfaceId && this.changes(surfaceId).data !== undefined;
    try {
      this.processor.processMessages([message]);
    } catch (error) {
      // The server has checked every message, so this is a bug. Keep the rest of the chat working.
      console.error('Could not apply an A2UI message', error);
    }
    // An update from the assistant must not make the user's own edits look old.
    if (surfaceId && !edited) this.known.set(surfaceId, this.read(surfaceId));
  }

  get(surfaceId: string) {
    return this.processor.model.surfacesMap.get(surfaceId);
  }

  /** A card's data, left out when the user hasn't changed anything. */
  changes(surfaceId: string): CardData {
    const json = this.read(surfaceId);
    return json === this.known.get(surfaceId)
      ? { surfaceId }
      : { surfaceId, data: JSON.parse(json) };
  }

  private read(surfaceId: string) {
    return JSON.stringify(this.get(surfaceId)?.dataModel.get('/') ?? null);
  }
}
