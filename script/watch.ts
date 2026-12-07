// Poll a fingerprint until it changes, then run the callback. Used by the shot scripts to
// recapture on source change (screenshots only — there is no HTML contact sheet anymore).
export const watchFingerprints = (
    interval: number,
    fingerprint: () => string,
    onCapture: () => void,
): void => {
    let last = fingerprint();
    const poll = (): void => {
        setTimeout(() => {
            const next = fingerprint();
            if (next !== last) {
                last = next;
                onCapture();
            }
            poll();
        }, interval);
    };
    poll();
};
