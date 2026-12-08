# conversationjs live code preview

**[play.conversationjs.dev](https://play.conversationjs.dev)**: the code that shows a Claude Code session as a playing
terminal in your own app, in plain HTML, React, Vue, Angular or Svelte, with a live preview that **runs** it. Change an
option, or the code itself, and the preview follows.

The library is [conversationjs](https://github.com/sdlctools/conversationjs) (`@conversationjs/element`,
`@conversationjs/react`, …), and its site, [conversationjs.dev](https://conversationjs.dev), has the same Get the code
page without the preview: its **Live preview** link opens this page with the options you chose there.

## It runs the code in its editor, on purpose

A playground has to. The React code in the editor is compiled in the browser by [sucrase](https://github.com/alangpierce/sucrase)
and run with `new Function` (`src/preview/runner.ts`), against a fixed table of imports: React, the page's own copies of
the conversationjs packages, and the log the page holds. HTML is put into the page with its `<script>` tags left out.
A repository scanner will rightly flag that line; this is why it lives here, in an app of its own, and not in the
library's repository.

What keeps it safe:

- **It runs only what is in the editor.** The page never loads code from its address, from storage or from messages,
  so a link can't run anything you didn't write or paste.
- **The address holds options, not code** (`src/options.ts`): each parameter is read against its set of values (a
  folder is a path, a session id an id, a title has no control characters), anything else is dropped, and the code is
  written from them by the library's generators, which quote every string. `test/options.test.ts` and
  `test/app.test.tsx` open hostile addresses and check that nothing in them runs.
- **The page's origin holds nothing**: no sign-in, no cookies, no storage. A log you drop stays in your browser.

As with any playground, don't paste code you don't trust.

## The link

conversationjs.dev links here with the page's options as query parameters, each only when it differs from the default:
`framework`, `with`, `form`, `load`, `cdn`, `folder`, `name`, `session`, `title`, `rows`, `theme`, `dir`, `history`,
`speed`, `startAt` and the checkboxes (`loop`, `chrome`, `scrollback`, `showTokens`, `expandable`, `autoPlay`,
`showThinking`, `showRestart`, `showControls`). The contract and the values are in conversationjs's
[`docs/design/live-code-preview.md`](https://github.com/sdlctools/conversationjs/blob/development/docs/design/live-code-preview.md);
the page's address follows its options, so you can share what you see.

## Develop

Node 24 or later.

```sh
npm install
npm run dev          # http://127.0.0.1:5181
npm test             # vitest, jsdom, axe
npm run typecheck
npm run build        # dist/, what GitHub Pages serves
```

The page uses the **published** packages from npm, so it previews what a developer installs. A conversationjs release
that adds an option reaches it when its dependencies are bumped (`npm install @conversationjs/react@latest
@conversationjs/element@latest`) and the option is added to the page and to `src/options.ts`.

## Deploy

`.github/workflows/pages.yml` builds and deploys on every push to `main`. The custom domain, `play.conversationjs.dev`,
is the repository's Pages setting, with a CNAME record to `sdlctools.github.io`.

## License

MIT
