import { defineConfig } from 'vitepress';

export default defineConfig({
    title: 'SpaceGraphJS Demo Gallery',
    description: 'Interactive demonstrations of SpaceGraphJS capabilities',
    themeConfig: {
        nav: [
            { text: 'Home', link: '/' },
            { text: 'Tours', link: '/tours' },
            { text: 'Matrix', link: '/matrix' },
        ],
        sidebar: {
            '/': [
                {
                    text: 'Overview',
                    items: [
                        { text: 'Getting Started', link: '/' },
                        { text: 'Visual Regression', link: '/visual' },
                        { text: 'Interaction Tours', link: '/tours' },
                        { text: 'Matrix Capture', link: '/matrix' },
                        { text: 'Self-Tuning', link: '/tuning' },
                    ],
                },
            ],
        },
        socialLinks: [
            { icon: 'github', link: 'https://github.com/spacegraphjs/spacegraphjs' },
        ],
    },
});