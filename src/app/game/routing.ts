export interface WeightedEdge {
  id: string;
  a: string;
  b: string;
  w: number;
}

export interface RouteResult {
  path: string[];
  links: string[];
  cost: number;
}

/**
 * Dijkstra shortest path over an undirected weighted graph.
 * Only edges passed in are considered, so callers filter out failed links/nodes
 * before calling — exactly how a link-state protocol (OSPF / IS-IS) reacts to
 * topology changes.
 */
export function shortestPath(
  edges: WeightedEdge[],
  src: string,
  dst: string,
): RouteResult | null {
  if (src === dst) return { path: [src], links: [], cost: 0 };

  const adj = new Map<string, { to: string; id: string; w: number }[]>();
  const add = (from: string, to: string, id: string, w: number) => {
    let list = adj.get(from);
    if (!list) adj.set(from, (list = []));
    list.push({ to, id, w });
  };
  for (const e of edges) {
    add(e.a, e.b, e.id, e.w);
    add(e.b, e.a, e.id, e.w);
  }
  if (!adj.has(src) || !adj.has(dst)) return null;

  const dist = new Map<string, number>([[src, 0]]);
  const prev = new Map<string, { node: string; link: string }>();
  const visited = new Set<string>();
  // Small binary min-heap of [cost, node].
  const heap: [number, string][] = [[0, src]];

  const push = (item: [number, string]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): [number, string] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };

  while (heap.length) {
    const [d, node] = pop();
    if (visited.has(node)) continue;
    visited.add(node);
    if (node === dst) break;
    for (const { to, id, w } of adj.get(node) ?? []) {
      const nd = d + w;
      if (nd < (dist.get(to) ?? Infinity)) {
        dist.set(to, nd);
        prev.set(to, { node, link: id });
        push([nd, to]);
      }
    }
  }

  if (!dist.has(dst)) return null;

  const path: string[] = [dst];
  const links: string[] = [];
  let cur = dst;
  while (cur !== src) {
    const p = prev.get(cur)!;
    links.unshift(p.link);
    path.unshift(p.node);
    cur = p.node;
  }
  return { path, links, cost: dist.get(dst)! };
}
