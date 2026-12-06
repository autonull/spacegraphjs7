import { fractalDetailHTML, type FractalDetail } from './model';

export type FractalDetailCard = {
    readonly element: HTMLElement;
    show(detail: FractalDetail | undefined): void;
    hide(): void;
    dispose(): void;
};

/** One labelled, polite live region with an explicit dismiss; facts come from `fractalDetail`. */
export const mountFractalDetail = (
    container: HTMLElement,
    id = 'fractal-detail',
): FractalDetailCard => {
    const element = document.createElement('aside');
    element.id = id;
    element.className = 'fractal-detail';
    element.setAttribute('role', 'region');
    element.setAttribute('aria-label', 'Selected committed facts');
    element.setAttribute('aria-live', 'polite');
    element.hidden = true;
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'fractal-detail-dismiss';
    dismiss.textContent = 'Dismiss';
    dismiss.setAttribute('aria-label', 'Dismiss selected facts');
    dismiss.addEventListener('click', () => {
        element.hidden = true;
    });
    const content = document.createElement('div');
    content.className = 'fractal-detail-content';
    element.append(dismiss, content);
    container.append(element);
    return {
        element,
        show: (detail) => {
            content.innerHTML = fractalDetailHTML(detail);
            element.hidden = false;
        },
        hide: () => {
            element.hidden = true;
        },
        dispose: () => element.remove(),
    };
};
