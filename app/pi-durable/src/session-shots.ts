export type SessionShot = {
    readonly id: string;
    readonly title: string;
    readonly question: string;
    readonly file: string;
    readonly search?: string;
    readonly action?: 'recap' | 'rename' | 'focus';
    readonly rtl?: boolean;
};

/** Captures of the recovered-session operator surfaces against the real isolated server. */
export const SESSION_SHOTS: readonly SessionShot[] = [
    {
        id: 'current',
        title: 'Graph — current node',
        question: 'Is the current node unmistakable, and do directed edges show their way?',
        file: 'pi-durable/sessions/current.png',
        action: 'focus',
    },
    {
        id: 'focus-inspector',
        title: 'Graph — focused node inspector',
        question: 'Does the focused node stay named, with its committed facts anchored beside it?',
        file: 'pi-durable/sessions/focus-inspector.png',
        action: 'focus',
    },
    {
        id: 'browser',
        title: 'Sessions — recovered browser',
        question: 'Can an operator see every recovered conversation, not just open tabs?',
        file: 'pi-durable/sessions/browser.png',
    },
    {
        id: 'search',
        title: 'Sessions — full-text search',
        question: 'Can an operator find a session by something said in an answer?',
        file: 'pi-durable/sessions/search.png',
        search: 'Paris.',
    },
    {
        id: 'recap',
        title: 'Sessions — one-line recap',
        question: 'Does a session recap name the first prompt and last committed answer?',
        file: 'pi-durable/sessions/recap.png',
        search: 'Capital of France?',
        action: 'recap',
    },
    {
        id: 'rename',
        title: 'Sessions — inline rename',
        question: 'Can a recovered conversation be named without leaving the panel?',
        file: 'pi-durable/sessions/rename.png',
        search: 'Auth review',
        action: 'rename',
    },
    {
        id: 'rtl',
        title: 'Sessions — RTL layout',
        question: 'Do the session rows and actions mirror without losing their targets?',
        file: 'pi-durable/sessions/rtl.png',
        search: 'Auth review',
        rtl: true,
    },
];
