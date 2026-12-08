# Working on the conversationjs live code preview: instructions for coding agents

A one-page Vite + React app: conversationjs's Get the code with a preview that runs the editor's code. Read the
[README](README.md) first, and conversationjs's [`docs/design/live-code-preview.md`](https://github.com/sdlctools/conversationjs/blob/development/docs/design/live-code-preview.md)
for why it is a repository of its own.

| Where            | What                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| `src/App.tsx`    | The page: the options, the editor, the preview, the sidebar's player                                |
| `src/options.ts` | The options, the code they make, and the address: the link's contract with conversationjs.dev       |
| `src/preview/`   | The runner (`new Function`, on purpose), the React and HTML previews, the page's player, the editor |
| `test/`          | Vitest with jsdom; axe on the page; hostile addresses                                               |

## Commands

```sh
npm install && npm run typecheck && npm test && npm run build && npm run format:check
```

## Rules

- **Never read code from anywhere but the editor**: not the address, not storage, not messages. The address holds
  options, each checked against its set of values in `src/options.ts`; a new parameter gets a rule there, a line in
  the design's table, and a hostile case in `test/options.test.ts`.
- **The link's contract is shared** with conversationjs's site (`examples/react-demo/src/code/liveLink.ts` there):
  change both, and the design's table, together.
- **The packages come from npm**, never from a local checkout.
- **Never commit a real conversation log**; `public/sample-session.jsonl` is made up (conversationjs's
  `fixtures/`).
- Prettier (4 spaces, single quotes, 160 columns; the workflows, 2 spaces), strict TypeScript.
- Commits: one logical change each, its subject starting with its conversationjs issue (`CVJ-<n>: …`).
