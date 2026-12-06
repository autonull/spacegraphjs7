import { type Page, type Locator } from '@playwright/test';

export interface ProofStep {
  name: string;
  action: (page: Page, canvas: Locator) => Promise<void>;
  waitMs?: number;
}

export interface ProofConfig {
  viewport?: { width: number; height: number };
  timeStretch?: number;
  baseWaitMs?: number;
}

const DEFAULT_CONFIG: Required<ProofConfig> = {
  viewport: { width: 1280, height: 800 },
  timeStretch: Number(process.env.SG_DURABLE_TIME_STRETCH ?? '1'),
  baseWaitMs: 300,
};

export async function runProofTour(
  page: Page,
  steps: ProofStep[],
  config: ProofConfig = {},
): Promise<void> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  await page.setViewportSize(cfg.viewport);
  const canvas = page.locator('#canvas canvas').first();

  for (const step of steps) {
    await step.action(page, canvas);
    const wait = (step.waitMs ?? cfg.baseWaitMs) * cfg.timeStretch;
    if (wait > 0) await page.waitForTimeout(wait);
  }
}

export const proofActions = {
  async boot(page: Page, query: string): Promise<void> {
    const { boot } = await import('./boot');
    await boot(page, query);
  },

  async zoomIn(page: Page, canvas: Locator, amount = 500): Promise<void> {
    await page.mouse.move(640, 323);
    await page.waitForTimeout(100);
    await page.mouse.wheel(0, -amount);
  },

  async zoomOut(page: Page, canvas: Locator, amount = 500): Promise<void> {
    await page.mouse.move(640, 323);
    await page.waitForTimeout(100);
    await page.mouse.wheel(0, amount);
  },

  async panTo(page: Page, canvas: Locator, fromX: number, fromY: number, toX: number, toY: number): Promise<void> {
    await page.mouse.move(fromX, fromY);
    await page.mouse.down();
    await page.mouse.move(toX, toY);
    await page.mouse.up();
  },

  async sendPrompt(page: Page, text: string): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'prompt', text);
  },

  async revealEntry(page: Page, entryId: string): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'reveal', entryId);
  },

  async setView(page: Page, view: string): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'setView', view);
  },

  async resetView(page: Page): Promise<void> {
    await page.keyboard.press('0');
  },

  async loadShot(page: Page, shotId: string, options?: { asOf?: number }): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'loadShot', shotId, options);
  },

  async forkAt(page: Page): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'forkAt');
  },

  async setTab(page: Page, tabId: string): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'setTab', tabId);
  },

  async approveTask(page: Page): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'lens', 'approve');
  },

  async toggleFocusLens(page: Page, target?: string): Promise<void> {
    const { call } = await import('./boot');
    await call(page, 'toggleFocusLens', target);
  },

  wait(ms: number): ProofStep {
    return {
      name: `wait ${ms}ms`,
      action: async () => {},
      waitMs: ms,
    };
  },
};

export function createTeaserSteps(): ProofStep[] {
  return [
    // 1. Cold boot + canvas tour (pan/zoom)
    {
      name: 'Cold boot',
      action: async (page) => {
        await proofActions.boot(page, '?shot=basic-turn');
      },
      waitMs: 2500,
    },
    {
      name: 'Zoom in',
      action: proofActions.zoomIn,
      waitMs: 3500,
    },
    {
      name: 'Zoom out',
      action: proofActions.zoomOut,
      waitMs: 3500,
    },
    {
      name: 'Settle zoom',
      action: async (page, canvas) => {
        await page.mouse.move(640, 323);
        await page.waitForTimeout(100);
        await page.mouse.wheel(0, -300);
      },
      waitMs: 2500,
    },

    // 2. Send prompt → auto-focus on new answer
    {
      name: 'Send prompt',
      action: async (page) => {
        await proofActions.sendPrompt(page, 'Reply with exactly: ready.');
      },
      waitMs: 9000,
    },

    // 3. Transcript home: expand a line, pin an overlay, Esc back home
    {
      name: 'Reveal answer',
      action: async (page) => {
        await proofActions.revealEntry(page, 'd:1:entry:1-answer');
      },
      waitMs: 4500,
    },
    {
      name: 'Transcript is home',
      action: async (page) => {
        await proofActions.setView(page, 'transcript');
      },
      waitMs: 3000,
    },
    {
      name: 'Expand answer line subgraph',
      action: async (page) => {
        const { call } = await import('./boot');
        await call(page, 'toggleLineExpansion', 'd:1:entry:1-answer');
      },
      waitMs: 4500,
    },
    {
      name: 'Pin graph overlay from transcript',
      action: async (page) => {
        const { call } = await import('./boot');
        await call(page, 'toggleOverlayPin', 'graph');
      },
      waitMs: 5000,
    },
    {
      name: 'Esc clears overlays back to clean REPL',
      action: async (page) => {
        await page.keyboard.press('Escape');
      },
      waitMs: 3500,
    },
    {
      name: 'Reset view',
      action: proofActions.resetView,
      waitMs: 3500,
    },

    // 4. Fork conversation
    {
      name: 'Load fork-tabs shot',
      action: async (page) => {
        await proofActions.loadShot(page, 'fork-tabs');
      },
      waitMs: 3500,
    },
    {
      name: 'Fork at selection',
      action: proofActions.forkAt,
      waitMs: 4500,
    },
    {
      name: 'Switch to tab 2',
      action: async (page) => {
        await proofActions.setTab(page, '2');
      },
      waitMs: 4500,
    },
    {
      name: 'Pan to fork edge',
      action: async (page, canvas) => {
        await proofActions.panTo(page, canvas, 400, 300, 500, 400);
      },
      waitMs: 4500,
    },

    // 5. Approve sleeping task
    {
      name: 'Load sleeping-approval shot',
      action: async (page) => {
        await proofActions.loadShot(page, 'sleeping-approval');
      },
      waitMs: 3500,
    },
    {
      name: 'Approve task',
      action: proofActions.approveTask,
      waitMs: 7000,
    },
    {
      name: 'Switch to tasks view',
      action: async (page) => {
        await proofActions.setView(page, 'tasks');
      },
      waitMs: 4500,
    },
    {
      name: 'Zoom into task hierarchy',
      action: async (page, canvas) => {
        await page.mouse.move(640, 323);
        await page.waitForTimeout(100);
        await page.mouse.wheel(0, -300);
      },
      waitMs: 4500,
    },

    // 6. Time travel + resume
    {
      name: 'Load compaction shot (asOf=2)',
      action: async (page) => {
        await proofActions.loadShot(page, 'compaction', { asOf: 2 });
      },
      waitMs: 7000,
    },
    {
      name: 'Load resumed shot',
      action: async (page) => {
        await proofActions.loadShot(page, 'resumed');
      },
      waitMs: 7000,
    },
    {
      name: 'Toggle focus lens on boundary',
      action: async (page) => {
        await proofActions.toggleFocusLens(page, 'd:1:conversation');
      },
      waitMs: 7000,
    },
  ];
}
