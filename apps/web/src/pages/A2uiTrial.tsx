// A trial run of A2UI. Read docs/A2UI-NOTES.md next to it.
import { renderMarkdown } from '@a2ui/markdown-it';
import { A2uiSurface, MarkdownContext, type ReactCatalogComponent } from '@a2ui/react';
import { MessageProcessor, type SurfaceModel } from '@a2ui/web_core';
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1';
import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';
import { useEffect, useState } from 'react';
import { get, post } from '../api.ts';

type LogEntry = { from: 'server' | 'browser'; message: unknown };

export default function A2uiTrial() {
  const [surfaces, setSurfaces] = useState<SurfaceModel<ReactCatalogComponent>[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const note = (from: LogEntry['from'], messages: unknown[]) =>
      setLog((entries) => [...entries, ...messages.map((message) => ({ from, message }))]);

    // The processor turns messages into surfaces. It holds the components and the data model.
    const processor = new MessageProcessor<ReactCatalogComponent>([basicCatalog], (action) => {
      // Runs when the user presses a button that has an action.
      const message = { version: '1.0', action };
      note('browser', [message]);
      void receive(post('/a2ui-trial', message));
    });

    async function receive(reply: Promise<AgentToRendererMessage[]>) {
      try {
        const messages = await reply;
        if (!active) return;
        note('server', messages);
        processor.processMessages(messages);
        setSurfaces([...processor.model.surfacesMap.values()]);
        setError('');
      } catch (error) {
        if (active) setError((error as Error).message);
      }
    }

    void receive(get('/a2ui-trial'));
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <h1>A2UI trial run</h1>
      <p className="muted">
        The server sent this card as JSON. React drew it without knowing what it would be.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <MarkdownContext.Provider value={renderMarkdown}>
        {surfaces.map((surface) => (
          <A2uiSurface key={surface.id} surface={surface} />
        ))}
      </MarkdownContext.Provider>

      <section className="stack">
        <h2>Messages</h2>
        {log.map(({ from, message }, i) => (
          <details key={i} className="card message">
            <summary>
              {from === 'server' ? 'Server → browser' : 'Browser → server'}:{' '}
              <strong>{Object.keys(message as object).find((key) => key !== 'version')}</strong>
            </summary>
            <pre>{JSON.stringify(message, null, 2)}</pre>
          </details>
        ))}
      </section>
    </>
  );
}
