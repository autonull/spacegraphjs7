# Mouse Interaction Contract

The graph is read with the mouse, so the mouse map is a contract of the library, not of the host:

| Gesture                              | Does                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Right button + drag                  | Pan the view (the view follows the cursor)                                                            |
| Left button + drag on the background | Pan the view — over the background the left button has nothing else to do                             |
| Wheel                                | Zoom about the point under the pointer                                                                |
| Trackpad pinch / two fingers         | Zoom about the fingers' midpoint; moving them pans                                                    |
| Middle click on a node               | Frame that node (auto-zoom, half a second)                                                            |
| Double click on a node               | Zoom to the node; double-click again to zoom back out                                                 |
| Double click on the void             | Zoom in about that point (Ctrl/Cmd + double-click zooms out)                                          |
| Middle button + drag                 | Orbit (3D only; an orthographic view has no orbit)                                                    |
| Left click on a node                 | Select it; the detail appears where the reader asked for it — on the node, beside it, or in the panel |
| Left drag on a node                  | Move it                                                                                               |
| Shift + drag on the background       | Box-select                                                                                            |

Zooming clamps at the camera's limits without drifting the target, in every projection. The stepped form for buttons and keys is `zoomBy(factor)` on the graph — a short glide by a magnification factor (`2` doubles the scale), anchored at the centre or, with `zoomByAt(factor, ndc)`, at a point — and the keyboard map is `+`/`−` to step (about the selection when there is one), `0`/`F` to fit all nodes and `Shift+F` to fit the selection. With the library chrome on, a compact zoom pill (steps, live percentage, a scrubbable track ticked at the band boundaries, band name, Fit) and a draggable, scroll-zoomable, keyboard-driven minimap that collapses to a chip keep the same affordances visible on the canvas itself.

The library owns the map; a host that draws cards over the canvas inherits it. Two rules keep a card readable: a control inside a card takes the mouse (the card does not drag out from under the reader, and its background still drags it), and a card draws its hover as an outline, so hovering never moves the controls under the reader's finger. A host that wants the left button to mean only "the nodes" turns the background pan off (`input.interaction.enableBackgroundPan`).
