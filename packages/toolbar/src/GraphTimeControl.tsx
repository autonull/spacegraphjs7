/**
 * GraphTimeControl - Time/scrubber control for the toolbar.
 */

import type { JSX } from '@solidjs/web';
import { Show, createSignal, createEffect, onCleanup } from 'solid-js';
import type { IconComponent } from '@spacegraphjs/shared/icons';
import type { PopoverComponent } from '@spacegraphjs/shared/popover';
import type { I18n } from '@spacegraphjs/shared/i18n';
import type { GraphViewData } from '@spacegraphjs/shared/types';
import { GraphIconButton } from './GraphIconButton';

export interface GraphTimeControlProps {
    checkpoint?: number;
    turnCount?: number;
    onCheckpoint?: (index: number) => void;
    model?: GraphViewData;
    i18n: I18n;
    Icon?: IconComponent;
    Popover?: PopoverComponent;
}

export function GraphTimeControl(props: GraphTimeControlProps): JSX.Element {
    const { i18n, Icon, ...rest } = props;
    const [timeOpen, setTimeOpen] = createSignal<boolean>();
    const offLive = () =>
        rest.checkpoint !== undefined &&
        rest.turnCount !== undefined &&
        rest.checkpoint < rest.turnCount - 1;
    const timeShown = () => timeOpen() ?? offLive();

    createEffect(
        () => undefined,
        () => {
            const handleCommand = (event: Event) => {
                const detail = (event as CustomEvent<{ name?: string }>).detail;
                if (detail?.name !== 'facets') return;
                const menu = document.querySelector<HTMLDetailsElement>(
                    '[data-slot="graph-toolbar-facets"]',
                );
                if (menu) menu.open = true;
            };
            window.addEventListener('graph:command', handleCommand);
            onCleanup(() => window.removeEventListener('graph:command', handleCommand));
        },
    );

    const turnStatuses = () => {
        // One index pass instead of a full node scan per turn (a long session has thousands of
        // turns over tens of thousands of nodes). First node wins, matching Array.find.
        const byID = new Map<string, NonNullable<typeof rest.model>['nodes'][number]>();
        for (const node of rest.model?.nodes ?? []) if (!byID.has(node.id)) byID.set(node.id, node);
        return (rest.model?.turns ?? []).map((id) => byID.get(id));
    };

    return (
        <Show when={rest.onCheckpoint && (rest.turnCount ?? 0) > 1} fallback={<></>}>
            <GraphIconButton
                label={i18n.t('ui.toolbar.time.toggle')}
                icon="outline-rotate-clockwise"
                pressed={timeShown()}
                slot="graph-time-toggle"
                onClick={() => setTimeOpen(!timeShown())}
                {...(Icon !== undefined ? { Icon } : {})}
            />
            <Show when={timeShown()} fallback={<></>}>
                <label
                    data-slot="session-graph-scrubber"
                    class="flex min-w-40 items-center gap-2 text-12-regular text-text-weak"
                >
                    <div class="relative flex min-w-24 flex-1 items-center">
                        <input
                            type="range"
                            min="1"
                            max={rest.turnCount}
                            step="1"
                            value={(rest.checkpoint ?? 0) + 1}
                            aria-label={i18n.t('ui.toolbar.time.aria')}
                            class="h-1 w-full"
                            onInput={(event) =>
                                rest.onCheckpoint?.(Number(event.currentTarget.value) - 1)
                            }
                        />
                        <div
                            data-slot="graph-time-ticks"
                            class="pointer-events-none absolute inset-x-0 top-2 flex justify-between"
                        >
                            {turnStatuses().map((node) => (
                                <span
                                    data-slot="graph-time-tick"
                                    data-status={node?.status ?? 'neutral'}
                                    title={node?.label}
                                    class={`h-1 w-px bg-border-weaker-base ${node?.status === 'failed' ? 'bg-[var(--border-critical-selected)]' : ''}`}
                                />
                            ))}
                        </div>
                    </div>
                    <output class="shrink-0 tabular-nums">
                        {i18n.t('ui.toolbar.time.value', {
                            current: String((rest.checkpoint ?? 0) + 1),
                            total: String(rest.turnCount),
                        })}
                    </output>
                </label>
            </Show>
        </Show>
    );
}
