// P8.2 — a Solid binding over the renderer contract and the `spacegraphjs/control` view controller.
// It owns only the Solid lifecycle; the mount/update/dispose policy lives in the framework-agnostic
// `GraphBinding`. It is written without JSX so the same source runs under the headless vitest suite.

import { createEffect, onCleanup } from 'solid-js';
import type { GraphRenderer, RenderModel, RenderTheme } from '@spacegraphjs/renderer';
import { bindingOptionsFrom, GraphBinding, type GraphViewPropsBase } from 'spacegraphjs/control';

export interface GraphViewProps extends GraphViewPropsBase<
    RenderTheme,
    GraphRenderer,
    RenderModel
> {
    class?: string;
    style?: Record<string, string>;
}

export const GraphView = (props: GraphViewProps) => {
    const container = document.createElement('div');
    container.style.width = '100%';
    container.style.height = '100%';
    if (props.class) container.className = props.class;
    if (props.style) Object.assign(container.style, props.style);

    let binding: GraphBinding<RenderTheme> | undefined;

    createEffect(
        () => undefined,
        () => {
            binding = new GraphBinding<RenderTheme>(bindingOptionsFrom(props));
            void binding.mount(container);
            return () => {
                binding?.dispose();
                binding = undefined;
            };
        },
    );

    createEffect(
        () => props.model,
        (model) => binding?.setModel(model),
    );
    createEffect(
        () => props.theme,
        (theme) => binding?.setTheme(theme),
    );
    createEffect(
        () => props.projection,
        (projection) => {
            if (projection) binding?.setProjection(projection);
        },
    );
    createEffect(
        () => props.selection ?? [],
        (selection) => binding?.setSelection(selection),
    );

    return container;
};
