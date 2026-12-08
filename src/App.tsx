import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { CodeForm, CodeProps, LogLoading } from '@conversationjs/react/code';
import { CDN_VERSION } from '@conversationjs/element/code';
import { CodeEditor, type CodeEditorHandle } from './preview/CodeEditor';
import { PreviewBridge } from './preview/bridge';
import { CodePreview } from './preview/CodePreview';
import { HtmlPreview } from './preview/HtmlPreview';
import { PreviewTransport } from './preview/PreviewTransport';
import { VirtualFiles } from './preview/runner';
import {
    codeFor,
    fromSearch,
    HISTORIES,
    IDENTIFIER,
    nameFor,
    historyFor,
    RUNS,
    ROWS,
    settle,
    SESSION_ID,
    SPEEDS,
    toSearch,
    usesComponent,
    FLAGS,
    type Flag,
    type Framework,
    type PageOptions,
    type ReactWith,
} from './options';

/*
  The live code preview: the code that shows a session as a terminal in your own app, in plain HTML (the
  <conversation-player> element), React, Vue, Angular or Svelte, with its options, and a preview that runs it
  (conversationjs's docs/design/live-code-preview.md, react-code.md and web-component.md). HTML and React run what the
  editor holds, the reader's edits included; Vue, Angular and Svelte would need their compilers in the page, so their
  code is shown, not run, and the preview shows the same player in plain HTML. The log stays in this page: the preview
  reads it under the path the code names. The page's address holds its options (options.ts), never its code.
*/

const SITE = 'https://conversationjs.dev';
const REPOSITORY = 'https://github.com/sdlctools/sdlctools-conversationjs-live-code-preview';

const REACT_WITH: { id: ReactWith; label: string }[] = [
    { id: 'element', label: 'Web Component · React 19+' },
    { id: 'component', label: 'React component · React 18+' },
];
const FRAMEWORK_LABELS: Record<Framework, string> = { html: 'HTML', react: 'React', vue: 'Vue', angular: 'Angular', svelte: 'Svelte' };
const HISTORY_LABELS = new Map<unknown, string>([
    ['animate', 'replay everything'],
    [1, 'the last turn'],
    [3, 'the last 3 turns'],
    ['instant', 'show history at once'],
]);

type Source = { kind: 'sample' } | { kind: 'file'; file: File };

/**
 * The log's session id (its file name in ~/.claude/projects), from its records; else its file name; else `session`.
 * Only an id-safe one: the code names the log by it, in a comment too.
 */
const sessionIdOf = (text: string, fileName?: string): string => {
    const safe = (id: string | undefined) => (id && SESSION_ID.test(id) ? id : undefined);
    for (const line of text.split('\n', 200)) {
        const id = /"sessionId"\s*:\s*"([^"]+)"/.exec(line)?.[1];
        if (id) return safe(id) ?? 'session';
    }
    return safe(fileName?.replace(/\.jsonl?$/i, '')) ?? 'session';
};

/** Which React each way in supports (conversationjs's docs/design/react-element.md), the one picked marked. */
const ReactVersions = ({ picked }: { picked: ReactWith }) => (
    <table className="findings react-versions">
        <caption className="visually-hidden">Which React versions each way in supports</caption>
        <thead>
            <tr>
                <th scope="col">Package</th>
                <th scope="col">React 18</th>
                <th scope="col">React 19 and later</th>
            </tr>
        </thead>
        <tbody>
            <tr className={picked === 'element' ? 'is-picked' : undefined}>
                <th scope="row">
                    <code>@conversationjs/element</code> (<code>{'<conversation-player>'}</code>)
                </th>
                <td>through a ref</td>
                <td>yes, as is</td>
            </tr>
            <tr className={picked === 'component' ? 'is-picked' : undefined}>
                <th scope="row">
                    <code>@conversationjs/react</code> (<code>{'<TranscriptPlayer>'}</code>)
                </th>
                <td>yes</td>
                <td>yes</td>
            </tr>
        </tbody>
    </table>
);

export const App = () => {
    // The options start as the address says (a link from conversationjs.dev's Get the code, say).
    const [options, setOptions] = useState<PageOptions>(() => fromSearch(window.location.search));
    const update = (change: Partial<PageOptions>) => setOptions((current) => settle({ ...current, ...change }));
    const { framework, reactWith, form, load, cdn, folder, name, session, props } = options;

    // The address follows the options, so it's always a link to what the page shows.
    useEffect(() => {
        const search = toSearch(options).toString();
        window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`);
    }, [options]);

    const [source, setSource] = useState<Source>({ kind: 'sample' });
    const [log, setLog] = useState<{ text: string; id: string } | null>(null);
    const [dragging, setDragging] = useState(false);

    // The log's text, and the session id the code names it by.
    useEffect(() => {
        let cancelled = false;
        const read = source.kind === 'sample' ? fetch(`${import.meta.env.BASE_URL}sample-session.jsonl`).then((r) => r.text()) : source.file.text();
        void read.then((text) => {
            if (!cancelled) setLog({ text, id: sessionIdOf(text, source.kind === 'file' ? source.file.name : undefined) });
        });
        return () => {
            cancelled = true;
        };
    }, [source]);

    const react = framework === 'react';
    const component = usesComponent(options);
    const generated = useMemo(() => codeFor(options, log?.id ?? 'session'), [options, log?.id]);
    const { logPath, previewHtml } = generated;
    const runs = RUNS.has(framework);

    // The page's link to the preview's player; a new log starts the preview as its code says.
    const bridge = useMemo(() => new PreviewBridge(), []);
    useEffect(() => bridge.forget(), [bridge, log]);

    // The page's files: the log, under the path the code names. Made while rendering, not in an effect: a preview's
    // effects run before this page's, so its first run must already find the log (or its player fetches the path).
    const files = useMemo(() => {
        const made = new VirtualFiles();
        if (log) made.set(logPath, log.text);
        return made;
    }, [log, logPath]);

    // The editor's code: the generated code until the reader edits it; an option change regenerates it. Followed while
    // rendering (React's "adjusting state when a prop changes"), not in an effect: the preview must never run the code
    // from before the change (with the log just read, that code names the placeholder path, which a static host 404s).
    const editor = useRef<CodeEditorHandle>(null);
    const [code, setCode] = useState(generated.code);
    const [codeOf, setCodeOf] = useState(generated.code);
    if (codeOf !== generated.code) {
        setCodeOf(generated.code);
        setCode(generated.code);
    }
    useEffect(() => editor.current?.replace(generated.code), [generated.code]);
    const edited = runs && code !== generated.code;

    const [copied, setCopied] = useState(false);
    const copy = async () => {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    };
    const download = useMemo(() => URL.createObjectURL(new Blob([code], { type: 'text/plain' })), [code]);
    useEffect(() => () => URL.revokeObjectURL(download), [download]);

    const set = <K extends keyof CodeProps>(key: K, value: CodeProps[K]) =>
        setOptions((current) => ({ ...current, props: { ...current.props, [key]: value } }));
    const check = (key: Flag, label: string) => (
        <label className="check">
            <input type="checkbox" checked={props[key] ?? FLAGS[key]} onChange={(e) => set(key, e.target.checked)} /> {label}
        </label>
    );
    const onDrop = (event: DragEvent) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) setSource({ kind: 'file', file });
    };

    const pickForm = (next: CodeForm) =>
        // The default name follows the form; a name of the reader's own stays.
        update({ form: next, name: name === nameFor('player') || name === nameFor('live') ? nameFor(next) : name });

    const live = form === 'live';
    const history = props.history ?? historyFor(form);
    return (
        <div className="app">
            <header className="app-header">
                <h1>
                    conversation<span>js</span> · Live code preview
                </h1>
                <p>
                    The code that shows a Claude Code session as a playing terminal in your app, running as you change it. The library, its docs and Get the
                    code without the preview: <a href={SITE}>conversationjs.dev</a>.
                </p>
            </header>
            <main className="app-main">
                <section
                    className={`stage code-stage${dragging ? ' is-dragging' : ''}`}
                    aria-label="The code and its preview"
                    onDragOver={(e) => (e.preventDefault(), setDragging(true))}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                >
                    <div className="code-frameworks" role="tablist" aria-label="The code's framework">
                        {(Object.keys(FRAMEWORK_LABELS) as Framework[]).map((id) => (
                            <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={framework === id}
                                className={framework === id ? 'active' : undefined}
                                onClick={() => update({ framework: id })}
                            >
                                {FRAMEWORK_LABELS[id]}
                            </button>
                        ))}
                    </div>
                    {!runs && (
                        <p className="hint" role="note">
                            The {FRAMEWORK_LABELS[framework]} code is shown, not run: the preview is the same player in plain HTML, with the same options.
                        </p>
                    )}
                    {live ? (
                        <div className="code-note" role="note">
                            <strong>The live form follows a session that @conversationjs/server serves,</strong> and this page, a static site, has none to
                            follow: here is its code. To see it run on your own machine, start conversationjs's site with <code>npm run dev:sessions</code>{' '}
                            (reading your sessions is your choice), or on made-up ones with <code>scripts/simulate-session.mjs</code>: see{' '}
                            <a href="https://github.com/sdlctools/conversationjs">its repository</a>.
                        </div>
                    ) : log ? (
                        react ? (
                            <CodePreview code={code} files={files} bridge={bridge} />
                        ) : (
                            <HtmlPreview html={previewHtml ?? code} files={files} bridge={bridge} />
                        )
                    ) : (
                        <p className="hint">Reading the log…</p>
                    )}

                    {react && (
                        <>
                            <div className="code-frameworks code-react-with" role="group" aria-label="React's way in">
                                {REACT_WITH.map(({ id, label }) => (
                                    <button
                                        key={id}
                                        type="button"
                                        aria-pressed={reactWith === id}
                                        className={reactWith === id ? 'active' : undefined}
                                        onClick={() => update({ reactWith: id })}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            <ReactVersions picked={reactWith} />
                        </>
                    )}
                    <div className="code-toolbar">
                        <span className="code-file">{generated.fileName}</span>
                        {edited && (
                            <span className="hint">
                                Edited by hand: changing an option writes the code again (Ctrl+Z brings your edits back).{' '}
                                <button type="button" className="link" onClick={() => editor.current?.replace(generated.code)}>
                                    Reset to the options
                                </button>
                            </span>
                        )}
                        <span className="code-actions">
                            <button type="button" onClick={() => void copy()}>
                                {copied ? 'Copied' : 'Copy'}
                            </button>
                            <a className="button" href={download} download={generated.fileName}>
                                Download
                            </a>
                        </span>
                    </div>
                    <CodeEditor
                        ref={editor}
                        initial={generated.code}
                        onChange={setCode}
                        label={`The code of ${generated.fileName}`}
                        language={framework === 'react' || framework === 'angular' ? 'tsx' : 'html'}
                        readOnly={!runs}
                    />
                    <div className="code-steps">
                        {generated.install ? (
                            <code>{generated.install}</code>
                        ) : (
                            <span className="hint">No install: the script tag loads the element from jsDelivr (release line {CDN_VERSION}).</span>
                        )}
                        {generated.setup && (
                            <div className="code-setup">
                                <span className="hint">Once, in {generated.setup.file}:</span>
                                <pre>{generated.setup.code}</pre>
                            </div>
                        )}
                        {generated.logFile && (
                            <span className="hint">
                                Put the log at{' '}
                                <code>{generated.logFile.relativeTo === 'public' ? `public/${generated.logFile.path}` : generated.logFile.path}</code>
                                {generated.logFile.relativeTo === 'component'
                                    ? `, next to ${generated.fileName} (Vite reads it with ?raw)`
                                    : ' (the site serves it)'}
                                , and mask its secrets first: <code>npx conversationjs-redact</code>.
                            </span>
                        )}
                    </div>
                </section>

                <aside className="panel" aria-label="Options">
                    <h2>Source</h2>
                    <div className="sources">
                        <button type="button" className={source.kind === 'sample' ? 'active' : undefined} onClick={() => setSource({ kind: 'sample' })}>
                            The sample session
                        </button>
                        <label className="button file-button">
                            Choose a log…
                            <input
                                type="file"
                                accept=".jsonl,application/x-ndjson"
                                onChange={(e) => e.target.files?.[0] && setSource({ kind: 'file', file: e.target.files[0] })}
                            />
                        </label>
                        <p className="hint">The log stays in this browser. The code names it by its session id{log ? `, ${log.id}` : ''}.</p>
                    </div>

                    <h2>Preview</h2>
                    <PreviewTransport
                        bridge={bridge}
                        startAt={props.startAt ?? 0}
                        onStartAt={(ms) => set('startAt', ms || undefined)}
                        {...(live && { idle: 'The live form has no preview here (see the note).' })}
                    />

                    <h2>The code</h2>
                    <div className="settings">
                        <label>
                            Form
                            <select value={form} onChange={(e) => pickForm(e.target.value as CodeForm)}>
                                {component ? (
                                    <>
                                        <option value="player">TranscriptPlayer</option>
                                        <option value="hook">hook + Terminal</option>
                                    </>
                                ) : (
                                    <option value="player">a log file</option>
                                )}
                                <option value="live">live session</option>
                            </select>
                        </label>
                        {live ? (
                            <label>
                                Session id
                                <input value={session} placeholder="the newest" onChange={(e) => update({ session: e.target.value })} />
                            </label>
                        ) : component ? (
                            <label>
                                The log
                                <select value={load} onChange={(e) => update({ load: e.target.value as LogLoading })}>
                                    <option value="url">fetched (fromUrl)</option>
                                    <option value="import">bundled (?raw)</option>
                                </select>
                            </label>
                        ) : framework === 'html' ? (
                            <label className="check">
                                <input type="checkbox" checked={cdn} onChange={(e) => update({ cdn: e.target.checked })} /> From the CDN
                            </label>
                        ) : null}
                        {!live && (
                            <label>
                                Folder
                                <input value={folder} onChange={(e) => update({ folder: e.target.value })} />
                            </label>
                        )}
                        {framework !== 'html' && (
                            <label>
                                Component
                                <input value={name} aria-invalid={!IDENTIFIER.test(name)} onChange={(e) => update({ name: e.target.value })} />
                            </label>
                        )}
                    </div>

                    <h2>What to show</h2>
                    <div className="settings">
                        <label>
                            History
                            <select value={HISTORIES.indexOf(history)} onChange={(e) => set('history', HISTORIES[Number(e.target.value)])}>
                                {HISTORIES.map((h, i) => (
                                    <option key={String(h)} value={i}>
                                        {HISTORY_LABELS.get(h)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Speed
                            <select value={props.speed ?? 1} onChange={(e) => set('speed', Number(e.target.value))}>
                                {SPEEDS.map((v) => (
                                    <option key={v} value={v}>
                                        {v}×
                                    </option>
                                ))}
                            </select>
                        </label>
                        {check('loop', 'Loop')}
                        {check('autoPlay', 'Play at once')}
                        {check('showThinking', 'Thinking')}
                        {check('showRestart', 'Restart button')}
                        {/* The hook form draws its own buttons: the controls are TranscriptPlayer's and the element's. */}
                        {form !== 'hook' && check('showControls', 'Controls (search)')}
                    </div>

                    <h2>How it looks</h2>
                    <div className="settings">
                        <label>
                            Title
                            <input value={props.title ?? ''} placeholder="~/app — claude" onChange={(e) => set('title', e.target.value)} />
                        </label>
                        <label>
                            Rows
                            <input
                                type="number"
                                min={ROWS.min}
                                max={ROWS.max}
                                value={props.rows ?? ROWS.default}
                                onChange={(e) => set('rows', Number(e.target.value) || ROWS.default)}
                            />
                        </label>
                        <label>
                            Theme
                            <select value={props.theme ?? 'dark'} onChange={(e) => set('theme', e.target.value as 'dark' | 'light')}>
                                <option value="dark">dark</option>
                                <option value="light">light</option>
                            </select>
                        </label>
                        <label>
                            Direction
                            <select value={props.dir ?? 'ltr'} onChange={(e) => set('dir', e.target.value as 'ltr' | 'rtl' | 'auto')}>
                                <option value="ltr">left to right</option>
                                <option value="rtl">right to left</option>
                                <option value="auto">line by line</option>
                            </select>
                        </label>
                        {check('chrome', 'Title bar')}
                        {check('scrollback', 'Scrollback')}
                        {check('showTokens', 'Token counter')}
                        {check('expandable', 'Expandable tools')}
                    </div>
                </aside>
            </main>
            <footer className="app-footer">
                <a href={SITE}>conversationjs.dev</a> · <a href={REPOSITORY}>This page's source</a> · MIT
            </footer>
        </div>
    );
};
