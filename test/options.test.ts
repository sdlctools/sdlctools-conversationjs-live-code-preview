import { describe, expect, it } from 'vitest';
import { codeFor, DEFAULT_OPTIONS, fromSearch, MAX_TEXT, toSearch, type PageOptions } from '../src/options';
import { compile } from '../src/preview/runner';

/*
  The link's contract with conversationjs.dev's Get the code (conversationjs's docs/design/live-code-preview.md,
  "The link"): the parameters, their values, and that a link carries options, never code.
*/

const options = (change: Partial<PageOptions>): PageOptions => ({ ...DEFAULT_OPTIONS, ...change });

describe('the address', () => {
    it('is empty for the defaults, and reads back as them', () => {
        expect(toSearch(DEFAULT_OPTIONS).toString()).toBe('');
        expect(fromSearch('')).toEqual(DEFAULT_OPTIONS);
    });

    it('writes every parameter of the table, and reads it back as it was', () => {
        const all = options({
            framework: 'react',
            reactWith: 'component',
            form: 'hook',
            load: 'import',
            cdn: false,
            folder: 'logs/claude',
            name: 'MySession',
            props: {
                title: '~/app — claude',
                rows: 24,
                theme: 'light',
                dir: 'rtl',
                history: 3,
                speed: 2,
                startAt: 20_000,
                loop: true,
                chrome: false,
                scrollback: false,
                showTokens: false,
                expandable: false,
                autoPlay: false,
                showThinking: true,
                showRestart: true,
                showControls: true,
            },
        });
        const search = toSearch(all);
        expect([...search.keys()]).toEqual([
            'framework',
            'with',
            'form',
            'load',
            'cdn',
            'folder',
            'name',
            'title',
            'rows',
            'theme',
            'dir',
            'history',
            'speed',
            'startAt',
            'loop',
            'chrome',
            'scrollback',
            'showTokens',
            'expandable',
            'autoPlay',
            'showThinking',
            'showRestart',
            'showControls',
        ]);
        expect(fromSearch(search.toString())).toEqual(all);
    });

    it('reads the live form with its session, its name and history following the form', () => {
        const read = fromSearch('form=live&session=0f3c5a2e&history=instant');
        expect(read).toMatchObject({ form: 'live', session: '0f3c5a2e', name: 'LiveSession', props: { history: 'instant' } });
        // The live form's own default history (its last turn) isn't written.
        expect(toSearch(options({ form: 'live', name: 'LiveSession', props: { history: 1 } })).toString()).toBe('form=live');
    });

    it('drops what it does not know, and values outside their sets', () => {
        const read = fromSearch(
            'framework=php&with=x&form=eval&load=fs&cdn=yes&name=lower&rows=999&theme=red&dir=up&history=2&speed=3&startAt=-5&loop=true&code=alert(1)',
        );
        expect(read).toEqual(DEFAULT_OPTIONS);
    });

    it('drops text longer than it allows', () => {
        expect(fromSearch(`title=${'x'.repeat(MAX_TEXT + 1)}`).props.title).toBeUndefined();
        expect(fromSearch(`title=${'x'.repeat(MAX_TEXT)}`).props.title).toHaveLength(MAX_TEXT);
    });

    it("keeps a form the framework has: the hook form is React's component's only", () => {
        expect(fromSearch('form=hook').form).toBe('player');
        expect(fromSearch('framework=react&form=hook').form).toBe('player');
        expect(fromSearch('framework=react&with=component&form=hook').form).toBe('hook');
    });
});

describe('a hostile address', () => {
    const HOSTILE = `"}); alert(1); ({" ' \` \${alert(1)} --> </script><img src=x onerror=alert(1)> {{constructor.constructor('alert(1)')()}}`;

    it('sets no folder or session that could end a comment in the code', () => {
        for (const bad of ['a\nalert(1)//', 'a b', 'x-->y', '</script>', 'a b', '"q"'])
            expect(fromSearch(new URLSearchParams({ form: 'player', folder: bad, session: bad }))).toMatchObject({ folder: 'conversations', session: '' });
        expect(fromSearch('folder=logs/claude_2026-12.v1&session=0f3c5a2e-7b41')).toMatchObject({ folder: 'logs/claude_2026-12.v1', session: '0f3c5a2e-7b41' });
    });

    it('sets no title with a control character in it', () => {
        expect(fromSearch(new URLSearchParams({ title: 'a\nb' })).props.title).toBeUndefined();
    });

    for (const framework of ['html', 'react', 'vue', 'angular', 'svelte'] as const)
        for (const reactWith of framework === 'react' ? (['element', 'component'] as const) : (['element'] as const))
            it(`writes a hostile title into ${framework}${framework === 'react' ? ` (${reactWith})` : ''} code as text, never into a comment`, () => {
                const { code, previewHtml } = codeFor(fromSearch(new URLSearchParams({ framework, with: reactWith, title: HOSTILE })), 'session');
                const comments = code.split('\n').filter((line) => /^\s*(\/\/|<!--)/.test(line));
                expect(comments.join('\n')).not.toContain('alert');
                if (framework === 'react') expect(compile(code).ok).toBe(true);
                // Markup the page puts into itself (the HTML preview): the title is an attribute's value, nothing more.
                const html = framework === 'html' ? code : previewHtml;
                if (html !== null) {
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    expect(doc.querySelector('img')).toBeNull();
                    expect(doc.querySelector('conversation-player')?.getAttribute('window-title')).toBe(HOSTILE);
                }
            });
});
