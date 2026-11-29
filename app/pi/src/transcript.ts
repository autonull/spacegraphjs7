import type { GraphViewData } from '@spacegraphjs/shared';
import { compactTurns, type CompactTurn } from './compact-turns';
import { button, el } from './dom';

/** The host facts the transcript renders and the actions its rows trigger. */
export interface TranscriptHost {
    view(): GraphViewData;
    revealed(): string;
    reveal(id: string): void;
    record(kind: string, meta: Readonly<Record<string, string | number | boolean>>): void;
    align(): void;
}

export const TRANSCRIPT_KINDS = new Set([
    'message',
    'tool',
    'read-tool',
    'artifact',
    'file',
    'approval',
    'error',
]);

/** Owns the transcript rows, their expanded state and the scroll overview. */
export class TranscriptView {
    #expanded = new Set<string>();
    #compact = false;

    constructor(private readonly host: TranscriptHost) {}

    setCompact(compact: boolean): void {
        this.#compact = compact;
        this.render();
    }

    render(): void {
        const focused = document.activeElement as HTMLElement | null;
        const restoreNode = focused?.closest<HTMLElement>('[data-node]')?.dataset.node;
        const restoreExpand = focused?.dataset.expand;
        const view = this.host.view();
        const messages = view.nodes.filter((node) => TRANSCRIPT_KINDS.has(node.kind));
        const byID = new Map(view.nodes.map((node) => [node.id, node]));
        const revealed = this.host.revealed();
        const turns = compactTurns(view);
        const rows = this.#compact
            ? turns.map((turn, index) => this.#compactRow(turn, index, revealed))
            : messages.map((node, index) => {
                  const expanded = this.#expanded.has(node.id);
                  const row = document.createElement('div');
                  row.className = 'spine-row';
                  row.dataset.expanded = String(expanded);
                  row.dataset.kind = node.kind;
                  const fullLabel = String(node.data?.fullLabel ?? node.label);
                  const text = String(node.data?.text ?? node.summary ?? '');
                  const detailID = `transcript-detail-${index}`;
                  const head = document.createElement('div');
                  head.className = 'spine-head';
                  const expand = button(expanded ? '▾' : '▸', () => this.toggle(node.id), {
                      className: 'spine-expand',
                      title: expanded ? 'Collapse detail' : 'Expand detail',
                      ariaLabel: `${expanded ? 'Collapse' : 'Expand'} detail for ${fullLabel}: ${text}`,
                      dataset: { expand: node.id },
                  });
                  expand.setAttribute('aria-expanded', String(expanded));
                  expand.setAttribute('aria-controls', detailID);
                  head.append(
                      button(`${fullLabel}: ${text}`, () => this.host.reveal(node.id), {
                          className: 'transcript-row',
                          dataset: { node: node.id, revealed: String(node.id === revealed) },
                      }),
                      expand,
                  );
                  const links = view.edges
                      .filter((edge) => edge.source === node.id || edge.target === node.id)
                      .slice(0, 3)
                      .map((edge) => {
                          const outgoing = edge.source === node.id;
                          const neighbor = outgoing ? edge.target : edge.source;
                          const relation = String(edge.data?.relation ?? edge.kind);
                          return `${outgoing ? '→' : '←'} ${relation} ${byID.get(neighbor)?.label ?? neighbor}`;
                      });
                  const detail = document.createElement('div');
                  detail.className = 'transcript-detail';
                  detail.id = detailID;
                  detail.textContent = [`${node.kind} · ${node.status}`, ...links].join(' · ');
                  row.append(head, detail);
                  return row;
              });
        el('transcript-list').replaceChildren(...rows);
        const list = el('transcript-list');
        const selector = restoreNode
            ? `.transcript-row[data-node="${CSS.escape(restoreNode)}"]`
            : restoreExpand
              ? `.spine-expand[data-expand="${CSS.escape(restoreExpand)}"]`
              : undefined;
        if (selector) list.querySelector<HTMLButtonElement>(selector)?.focus();
        this.#renderOverview(
            this.#compact ? turns.flatMap((turn) => turn.nodeIDs) : messages.map((node) => node.id),
        );
        this.host.align();
    }

    toggle(id: string): void {
        if (this.#expanded.has(id)) this.#expanded.delete(id);
        else this.#expanded.add(id);
        this.host.record('transcript:expand', { node: id, expanded: this.#expanded.has(id) });
        this.render();
    }

    updateOverview(): void {
        const pane = el('transcript');
        const view =
            el('transcript-overview').querySelector<SVGRectElement>('[data-transcript-view]');
        if (!view) return;
        const fraction = pane.clientHeight / Math.max(pane.scrollHeight, 1);
        const height = Math.max(12, 200 * fraction);
        const max = Math.max(pane.scrollHeight - pane.clientHeight, 1);
        view.setAttribute('height', String(height));
        view.setAttribute('y', String((pane.scrollTop / max) * (200 - height)));
        el('transcript-overview').setAttribute(
            'aria-valuenow',
            String(Math.round((pane.scrollTop / max) * 100)),
        );
    }

    #compactRow(turn: CompactTurn, index: number, revealed: string): HTMLElement {
        const expanded = this.#expanded.has(turn.id);
        const detailID = `transcript-detail-${index}`;
        const node = turn.nodeIDs[0] ?? turn.id;
        const row = document.createElement('div');
        row.className = 'spine-row';
        row.dataset.expanded = String(expanded);
        row.dataset.kind = 'message';
        row.dataset.compact = turn.id;
        const head = document.createElement('div');
        head.className = 'spine-head';
        const summary = `${turn.prompt}${turn.tools.length ? ` → ${turn.tools.join(', ')}` : ''} → ${turn.answer}`;
        const expand = button(expanded ? '▾' : '▸', () => this.toggle(turn.id), {
            className: 'spine-expand',
            title: expanded ? 'Collapse detail' : 'Expand detail',
            ariaLabel: `${expanded ? 'Collapse' : 'Expand'} detail for ${summary}`,
            dataset: { expand: turn.id },
        });
        expand.setAttribute('aria-expanded', String(expanded));
        expand.setAttribute('aria-controls', detailID);
        head.append(
            button(summary, () => this.host.reveal(node), {
                className: 'transcript-row',
                dataset: { node, revealed: String(turn.nodeIDs.includes(revealed)) },
            }),
            expand,
        );
        const detail = document.createElement('div');
        detail.className = 'transcript-detail';
        detail.id = detailID;
        detail.textContent = [
            ...(turn.thinking ? [`thinking: ${turn.thinking}`] : []),
            ...turn.tools.map((tool) => `tool: ${tool}`),
            `${turn.nodeIDs.length} facts`,
        ].join(' · ');
        row.append(head, detail);
        return row;
    }

    #renderOverview(ids: readonly string[]): void {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 16 200');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('aria-hidden', 'true');
        const view = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        view.setAttribute('x', '2');
        view.setAttribute('width', '12');
        view.setAttribute('data-transcript-view', '');
        svg.append(view);
        for (const [index, id] of ids.entries()) {
            const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            dot.setAttribute('cx', '8');
            dot.setAttribute('cy', String(((index + 0.5) / Math.max(ids.length, 1)) * 200));
            dot.setAttribute('r', '2.4');
            dot.setAttribute('data-transcript-node', id);
            svg.append(dot);
        }
        el('transcript-overview').replaceChildren(svg);
        this.updateOverview();
    }
}
