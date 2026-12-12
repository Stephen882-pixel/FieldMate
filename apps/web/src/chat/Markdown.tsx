import ReactMarkdown from 'react-markdown';

/** Markdown from the assistant, in bubbles and on cards. */
export function Markdown({ markdown }: { markdown: string }) {
  // No images: loading one would tell its server what the assistant wrote.
  return <ReactMarkdown disallowedElements={['img']}>{markdown}</ReactMarkdown>;
}
