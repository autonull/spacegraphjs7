/**
 * Menubar pulldowns: one menu open at a time, outside presses and Escape
 * close it, and arrow keys move through the items. The items are ordinary
 * buttons, so Enter and Space activate them natively.
 */

export const mountMenus = (bar: HTMLElement): void => {
    const menus = [...bar.querySelectorAll<HTMLElement>('.menu')];
    let open: HTMLElement | undefined;

    const triggerOf = (menu: HTMLElement): HTMLButtonElement | null =>
        menu.querySelector<HTMLButtonElement>('.menu-trigger');
    const popOf = (menu: HTMLElement): HTMLElement | null =>
        menu.querySelector<HTMLElement>('.menu-pop');
    const itemsOf = (menu: HTMLElement): HTMLElement[] => [
        ...(popOf(menu)?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []),
    ];

    const setOpen = (menu: HTMLElement | undefined, focusFirst = false): void => {
        if (open === menu) return;
        if (open) {
            open.classList.remove('open');
            triggerOf(open)?.setAttribute('aria-expanded', 'false');
            const pop = popOf(open);
            if (pop) pop.hidden = true;
        }
        open = menu;
        if (!menu) return;
        menu.classList.add('open');
        triggerOf(menu)?.setAttribute('aria-expanded', 'true');
        const pop = popOf(menu);
        if (pop) pop.hidden = false;
        if (focusFirst) requestAnimationFrame(() => itemsOf(menu)[0]?.focus());
    };

    for (const menu of menus) {
        const trigger = triggerOf(menu);
        const pop = popOf(menu);
        if (!trigger || !pop) continue;
        trigger.addEventListener('click', () => setOpen(open === menu ? undefined : menu));
        trigger.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            setOpen(menu, true);
        });
        pop.addEventListener('keydown', (event) => {
            const items = itemsOf(menu);
            const index = items.indexOf(document.activeElement as HTMLElement);
            if (event.key === 'Escape') {
                event.preventDefault();
                setOpen(undefined);
                trigger.focus();
                return;
            }
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            items[(index + step + items.length) % items.length]?.focus();
        });
        pop.addEventListener('click', (event) => {
            if ((event.target as HTMLElement).closest('[role^="menuitem"]')) setOpen(undefined);
        });
    }

    document.addEventListener(
        'pointerdown',
        (event) => {
            if (open && event.target instanceof Node && !open.contains(event.target))
                setOpen(undefined);
        },
        true,
    );
    document.addEventListener('focusin', (event) => {
        if (open && event.target instanceof Node && !open.contains(event.target))
            setOpen(undefined);
    });
    window.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        const trigger = triggerOf(open);
        setOpen(undefined);
        trigger?.focus();
    });
};
