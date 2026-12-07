/**
 * GraphShowControl - Show options for the toolbar (manual history, detail mode, peek, follow log, windows, legend, gallery, turn map, expand).
 */

import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { menuOption } from '@spacegraphjs/shared/menu';
import type { IconComponent } from '@spacegraphjs/shared/icons';
import type { PopoverComponent } from '@spacegraphjs/shared/popover';
import type { I18n } from '@spacegraphjs/shared/i18n';
import type { DetailMode, GraphViewData } from '@spacegraphjs/shared/types';
import { DETAIL_MODES, VOCABULARY_KEYS } from '@spacegraphjs/shared/types';
import { GraphIconButton } from './GraphIconButton';

export interface GraphShowControlProps {
    manualHistoryLength?: number;
    manualFutureLength?: number;
    onUndoManual?: () => void;
    onRedoManual?: () => void;
    detailMode?: DetailMode;
    onDetailModeChange?: (mode: DetailMode) => void;
    peek?: boolean;
    onTogglePeek?: () => void;
    followLog?: boolean;
    onFollowLogChange?: (follow: boolean) => void;
    focus?: boolean;
    onToggleFocus?: () => void;
    onOpenWindow?: (kind: string, nodeID?: string) => void;
    model?: GraphViewData;
    legend?: boolean;
    onToggleLegend?: () => void;
    gallery?: boolean;
    onToggleGallery?: () => void;
    onTurnMap?: () => void;
    onExpandGraph?: () => void;
    i18n: I18n;
    Icon?: IconComponent;
    Popover?: PopoverComponent;
}

export function GraphShowControl(props: GraphShowControlProps): JSX.Element {
    const { i18n, Icon, ...rest } = props;

    return (
        <>
            <Show
                when={
                    rest.manualHistoryLength !== undefined || rest.manualFutureLength !== undefined
                }
                fallback={<></>}
            >
                <div data-slot="graph-toolbar-manual-history">
                    <GraphIconButton
                        label={i18n.t('ui.toolbar.undo')}
                        icon="outline-undo"
                        onClick={rest.onUndoManual ?? (() => {})}
                        disabled={(rest.manualHistoryLength ?? 0) === 0}
                        slot="graph-undo-option"
                        {...(Icon !== undefined ? { Icon } : {})}
                    />
                    <GraphIconButton
                        label={i18n.t('ui.toolbar.redo')}
                        icon="outline-redo"
                        onClick={rest.onRedoManual ?? (() => {})}
                        disabled={(rest.manualFutureLength ?? 0) === 0}
                        slot="graph-redo-option"
                        {...(Icon !== undefined ? { Icon } : {})}
                    />
                </div>
            </Show>
            <Show when={rest.onDetailModeChange} fallback={<></>}>
                <div data-slot="graph-toolbar-detail">
                    <div class="px-2 py-1 text-12-regular text-text-weak">
                        {i18n.t('ui.toolbar.detailMode')}
                    </div>
                    {DETAIL_MODES.map((mode) =>
                        menuOption({
                            label: i18n.t(VOCABULARY_KEYS.detailMode[mode]),
                            onClick: () => rest.onDetailModeChange?.(mode),
                            pressed: rest.detailMode === mode,
                            slot: 'graph-detail-mode-option',
                            value: mode,
                        }),
                    )}
                </div>
            </Show>
            <Show when={rest.onTogglePeek} fallback={<></>}>
                {menuOption({
                    label: i18n.t('ui.toolbar.peek'),
                    onClick: () => rest.onTogglePeek?.(),
                    ...(rest.peek !== undefined ? { pressed: rest.peek } : {}),
                    slot: 'graph-peek-option',
                    keepOpen: true,
                })}
            </Show>
            <Show when={rest.onFollowLogChange} fallback={<></>}>
                {menuOption({
                    label: rest.followLog
                        ? i18n.t('ui.toolbar.followLog')
                        : i18n.t('ui.toolbar.followLogOff'),
                    onClick: () => rest.onFollowLogChange?.(!rest.followLog),
                    ...(rest.followLog !== undefined ? { pressed: rest.followLog } : {}),
                    slot: 'graph-follow-log-option',
                    keepOpen: true,
                    ariaLabel: i18n.t('ui.toolbar.followLog'),
                })}
            </Show>
            <Show when={rest.onToggleFocus} fallback={<></>}>
                {menuOption({
                    label: rest.focus ? i18n.t('ui.toolbar.focus') : i18n.t('ui.toolbar.focusOff'),
                    onClick: () => rest.onToggleFocus?.(),
                    ...(rest.focus !== undefined ? { pressed: rest.focus } : {}),
                    slot: 'graph-focus-option',
                    keepOpen: true,
                    ariaLabel: i18n.t('ui.toolbar.focus'),
                })}
            </Show>
            <Show when={rest.onOpenWindow} fallback={<></>}>
                <GraphIconButton
                    label={i18n.t('ui.toolbar.minimap')}
                    icon="layout-bottom"
                    onClick={() => rest.onOpenWindow?.('minimap')}
                    {...(Icon !== undefined ? { Icon } : {})}
                />
            </Show>
            <Show when={rest.onOpenWindow && rest.model?.workspaceRoot} fallback={<></>}>
                <GraphIconButton
                    label={i18n.t('ui.toolbar.filesystem')}
                    icon="folder-tree"
                    onClick={() => rest.onOpenWindow?.('filesystem')}
                    {...(Icon !== undefined ? { Icon } : {})}
                />
            </Show>
            <Show when={rest.onToggleLegend} fallback={<></>}>
                <GraphIconButton
                    label={i18n.t('ui.toolbar.legend')}
                    icon="outline-sliders"
                    {...(rest.legend !== undefined ? { pressed: rest.legend } : {})}
                    onClick={() => rest.onToggleLegend?.()}
                    {...(Icon !== undefined ? { Icon } : {})}
                />
            </Show>
            <Show when={rest.onToggleGallery} fallback={<></>}>
                <GraphIconButton
                    label={i18n.t('ui.toolbar.gallery')}
                    icon="dot-grid"
                    {...(rest.gallery !== undefined ? { pressed: rest.gallery } : {})}
                    onClick={() => rest.onToggleGallery?.()}
                    {...(Icon !== undefined ? { Icon } : {})}
                />
            </Show>
            <Show when={rest.onTurnMap} fallback={<></>}>
                <GraphIconButton
                    label={i18n.t('ui.toolbar.turnMap')}
                    icon="outline-worktree"
                    onClick={() => rest.onTurnMap?.()}
                    {...(Icon !== undefined ? { Icon } : {})}
                />
            </Show>
            <Show when={rest.onExpandGraph} fallback={<></>}>
                <GraphIconButton
                    label={i18n.t('ui.toolbar.expandGraph')}
                    icon="arrow-up-right"
                    onClick={() => rest.onExpandGraph?.()}
                    {...(Icon !== undefined ? { Icon } : {})}
                />
            </Show>
        </>
    );
}
