import { shortestPath, WeightedEdge } from './routing';

describe('shortestPath (Dijkstra)', () => {
  //   A --1-- B --1-- C
  //    \_____ 5 _____/
  const edges: WeightedEdge[] = [
    { id: 'ab', a: 'A', b: 'B', w: 1 },
    { id: 'bc', a: 'B', b: 'C', w: 1 },
    { id: 'ac', a: 'A', b: 'C', w: 5 },
  ];

  it('finds the cheapest multi-hop path', () => {
    const r = shortestPath(edges, 'A', 'C')!;
    expect(r.path).toEqual(['A', 'B', 'C']);
    expect(r.links).toEqual(['ab', 'bc']);
    expect(r.cost).toBe(2);
  });

  it('reroutes when a link fails', () => {
    const r = shortestPath(edges.filter((e) => e.id !== 'bc'), 'A', 'C')!;
    expect(r.path).toEqual(['A', 'C']);
    expect(r.cost).toBe(5);
  });

  it('treats links as bidirectional', () => {
    expect(shortestPath(edges, 'C', 'A')!.path).toEqual(['C', 'B', 'A']);
  });

  it('returns null when the network is partitioned', () => {
    expect(shortestPath([edges[0]], 'A', 'C')).toBeNull();
  });

  it('handles source equal to destination', () => {
    expect(shortestPath(edges, 'A', 'A')).toEqual({ path: ['A'], links: [], cost: 0 });
  });
});
