import { reactCode, type CodeForm, type CodeProps, type LogLoading } from '@conversationjs/react/code';
import { elementCode, type ElementFramework } from '@conversationjs/element/code';
import type { HistoryMode } from '@conversationjs/react';

/*
  The page's options, the code they make, and the page's address: the link's contract with conversationjs.dev's
  Get the code (conversationjs's docs/design/live-code-preview.md, "The link"). A link carries options, never code:
  every parameter is read against its set of values, and one the page doesn't know, or a value outside its set, is
  dropped. The code is then written by the library's own generators, which quote every string they write.
*/

export type Framework = ElementFramework;
/** React's two ways in: the element (React 19 and later, the default), or `@conversationjs/react`'s component. */
export type ReactWith = 'component' | 'element';

export interface PageOptions {
    framework: Framework;
    reactWith: ReactWith;
    form: CodeForm;
    load: LogLoading;
    /** HTML: the element from jsDelivr (a script tag), or from npm. */
    cdn: boolean;
    /** Where the log goes, in the site (or beside the component, bundled). */
    folder: string;
    /** The component's name; the form's default when it isn't an identifier. */
    name: string;
    /** The live form's session id; empty for the newest. */
    session: string;
    props: CodeProps;
}

export const FRAMEWORKS: readonly Framework[] = ['html', 'react', 'vue', 'angular', 'svelte'];
export const IDENTIFIER = /^[A-Z][A-Za-z0-9_]*$/;
/** The longest text a link may set (a title, a folder, a session id). */
export const MAX_TEXT = 200;
/**
 * A folder, a path: the characters of a URL's path, no more. The generators write it into a comment as well as into
 * strings, and a newline or a `-->` would end that comment.
 */
export const PATH = /^[A-Za-z0-9._~@+/-]*$/;
/** A session id: a log's file name without `.jsonl`. */
export const SESSION_ID = /^[A-Za-z0-9._-]*$/;
/** Control characters, which no title needs. */
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/;

export const nameFor = (form: CodeForm): string => (form === 'live' ? 'LiveSession' : 'SessionReplay');
export const historyFor = (form: CodeForm): HistoryMode => (form === 'live' ? 1 : 'animate');

export const DEFAULT_OPTIONS: PageOptions = {
    framework: 'html',
    reactWith: 'element',
    form: 'player',
    load: 'url',
    cdn: true,
    folder: 'conversations',
    name: nameFor('player'),
    session: '',
    props: {},
};

/** The checkboxes, with the value each has when the code doesn't set it. */
export const FLAGS = {
    loop: false,
    chrome: true,
    scrollback: true,
    showTokens: true,
    expandable: true,
    autoPlay: true,
    showThinking: false,
    showRestart: false,
    showControls: false,
} as const satisfies Partial<Record<keyof CodeProps, boolean>>;
export type Flag = keyof typeof FLAGS;

export const SPEEDS = [0.5, 1, 2, 4] as const;
export const HISTORIES: readonly HistoryMode[] = ['animate', 1, 3, 'instant'];
export const ROWS = { min: 4, max: 60, default: 18 } as const;

/** The hook form is React's components' only; anywhere else the form is a log file. */
export const usesComponent = (options: Pick<PageOptions, 'framework' | 'reactWith'>): boolean =>
    options.framework === 'react' && options.reactWith === 'component';

/** Options that hold together: a form the framework has. */
export function settle(options: PageOptions): PageOptions {
    return options.form === 'hook' && !usesComponent(options) ? { ...options, form: 'player' } : options;
}

// --- the address -------------------------------------------------------------------------------------------------

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | undefined => values.find((v) => v === value);
const text = (value: string | null, allowed?: RegExp): string | undefined =>
    value !== null && value.length <= MAX_TEXT && (allowed ? allowed.test(value) : !CONTROL.test(value)) ? value : undefined;
const integer = (value: string | null, min: number, max: number): number | undefined => {
    if (value === null || !/^\d{1,9}$/.test(value)) return undefined;
    const n = Number(value);
    return n >= min && n <= max ? n : undefined;
};
const flag = (value: string | null): boolean | undefined => (value === '1' ? true : value === '0' ? false : undefined);

/** The options a page's address asks for: what it doesn't say, or says wrongly, is the default. */
export function fromSearch(search: string | URLSearchParams): PageOptions {
    const q = typeof search === 'string' ? new URLSearchParams(search) : search;
    const form = oneOf(['player', 'hook', 'live'] as const, q.get('form')) ?? DEFAULT_OPTIONS.form;
    const props: CodeProps = {};
    const title = text(q.get('title'));
    if (title) props.title = title;
    const rows = integer(q.get('rows'), ROWS.min, ROWS.max);
    if (rows !== undefined) props.rows = rows;
    const theme = oneOf(['dark', 'light'] as const, q.get('theme'));
    if (theme) props.theme = theme;
    const dir = oneOf(['ltr', 'rtl', 'auto'] as const, q.get('dir'));
    if (dir) props.dir = dir;
    const history = HISTORIES.find((h) => String(h) === q.get('history'));
    if (history !== undefined) props.history = history;
    const speed = SPEEDS.find((s) => String(s) === q.get('speed'));
    if (speed !== undefined) props.speed = speed;
    const startAt = integer(q.get('startAt'), 0, 24 * 3600_000);
    if (startAt) props.startAt = startAt;
    for (const key of Object.keys(FLAGS) as Flag[]) {
        const value = flag(q.get(key));
        if (value !== undefined) props[key] = value;
    }
    const name = q.get('name');
    return settle({
        framework: oneOf(FRAMEWORKS, q.get('framework')) ?? DEFAULT_OPTIONS.framework,
        reactWith: oneOf(['element', 'component'] as const, q.get('with')) ?? DEFAULT_OPTIONS.reactWith,
        form,
        load: oneOf(['url', 'import'] as const, q.get('load')) ?? DEFAULT_OPTIONS.load,
        cdn: flag(q.get('cdn')) ?? DEFAULT_OPTIONS.cdn,
        folder: text(q.get('folder'), PATH) ?? DEFAULT_OPTIONS.folder,
        name: name !== null && IDENTIFIER.test(name) && name.length <= MAX_TEXT ? name : nameFor(form),
        session: text(q.get('session'), SESSION_ID) ?? '',
        props,
    });
}

/** The address for these options: only what differs from the defaults, in the table's order. */
export function toSearch(options: PageOptions): URLSearchParams {
    const q = new URLSearchParams();
    const d = DEFAULT_OPTIONS;
    if (options.framework !== d.framework) q.set('framework', options.framework);
    if (options.reactWith !== d.reactWith) q.set('with', options.reactWith);
    if (options.form !== d.form) q.set('form', options.form);
    if (options.load !== d.load) q.set('load', options.load);
    if (options.cdn !== d.cdn) q.set('cdn', options.cdn ? '1' : '0');
    if (options.folder !== d.folder) q.set('folder', options.folder);
    if (options.name !== nameFor(options.form) && IDENTIFIER.test(options.name)) q.set('name', options.name);
    if (options.session) q.set('session', options.session);
    const p = options.props;
    if (p.title) q.set('title', p.title);
    if (p.rows !== undefined && p.rows !== ROWS.default) q.set('rows', String(p.rows));
    if (p.theme && p.theme !== 'dark') q.set('theme', p.theme);
    if (p.dir && p.dir !== 'ltr') q.set('dir', p.dir);
    if (p.history !== undefined && p.history !== historyFor(options.form)) q.set('history', String(p.history));
    if (p.speed !== undefined && p.speed !== 1) q.set('speed', String(p.speed));
    if (p.startAt) q.set('startAt', String(p.startAt));
    for (const [key, initial] of Object.entries(FLAGS) as [Flag, boolean][]) {
        const value = p[key];
        if (value !== undefined && value !== initial) q.set(key, value ? '1' : '0');
    }
    return q;
}

// --- the code ----------------------------------------------------------------------------------------------------

export interface Code {
    code: string;
    fileName: string;
    install: string | null;
    setup: { file: string; code: string } | null;
    logFile: { path: string; relativeTo: 'public' | 'component' } | null;
    /** Where the code reads the log (the path the preview holds the log under). */
    logPath: string;
    /** For code the page can't run (Vue, Angular, Svelte): the same player in plain HTML, for the preview. */
    previewHtml: string | null;
}

/** The frameworks whose code the page runs. */
export const RUNS: ReadonlySet<Framework> = new Set(['html', 'react']);

/** The code for these options, the log named by its session id. */
export function codeFor(options: PageOptions, logId: string): Code {
    const { framework, form, load, folder, props, cdn } = options;
    const component = usesComponent(options);
    // A bundled log is React's components' (Vite's ?raw); the element reads a URL.
    const bundled = component && load === 'import';
    const logPath = `${bundled ? './' : '/'}${folder.replace(/^\.?\/+|\/+$/g, '')}${folder ? '/' : ''}${logId}.jsonl`;
    const name = IDENTIFIER.test(options.name) ? options.name : nameFor(form);
    const session = options.session.trim();
    const live = form === 'live' ? (session ? { session } : {}) : undefined;
    const generated = component
        ? reactCode({ form, load, log: logPath, props, name, ...(session && { session }) })
        : elementCode({ framework, log: logPath, ...(live && { live }), props, name, cdn });
    const previewHtml = RUNS.has(framework) ? null : elementCode({ framework: 'html', cdn: false, log: logPath, ...(live && { live }), props }).code;
    return {
        code: generated.code,
        fileName: generated.fileName,
        install: generated.install || null,
        setup: 'setup' in generated && generated.setup ? generated.setup : null,
        logFile: generated.logFile,
        logPath,
        previewHtml,
    };
}
