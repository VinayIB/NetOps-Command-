import { LabelSide, NetLink, NetNode, NodeTier } from './models';

interface RawNode {
  id: string;
  name: string;
  x: number;
  y: number;
  tier: NodeTier;
  label: LabelSide;
}

/** Stylised UK backbone. Coordinates live in a 600 x 760 SVG viewBox. */
const RAW_NODES: RawNode[] = [
  { id: 'abd', name: 'Aberdeen', x: 330, y: 95, tier: 'metro', label: 'e' },
  { id: 'edi', name: 'Edinburgh', x: 290, y: 185, tier: 'metro', label: 'e' },
  { id: 'gla', name: 'Glasgow', x: 215, y: 195, tier: 'core', label: 'w' },
  { id: 'bel', name: 'Belfast', x: 100, y: 300, tier: 'metro', label: 's' },
  { id: 'ncl', name: 'Newcastle', x: 350, y: 285, tier: 'metro', label: 'e' },
  { id: 'lds', name: 'Leeds', x: 345, y: 385, tier: 'core', label: 'e' },
  { id: 'man', name: 'Manchester', x: 290, y: 410, tier: 'core', label: 's' },
  { id: 'liv', name: 'Liverpool', x: 235, y: 405, tier: 'metro', label: 'w' },
  { id: 'not', name: 'Nottingham', x: 365, y: 465, tier: 'metro', label: 'e' },
  { id: 'bhm', name: 'Birmingham', x: 300, y: 510, tier: 'core', label: 'w' },
  { id: 'cam', name: 'Cambridge', x: 435, y: 530, tier: 'metro', label: 'e' },
  { id: 'ips', name: 'Ipswich', x: 500, y: 560, tier: 'metro', label: 'e' },
  { id: 'lon', name: 'London', x: 420, y: 620, tier: 'core', label: 'e' },
  { id: 'brs', name: 'Bristol', x: 255, y: 610, tier: 'core', label: 's' },
  { id: 'cdf', name: 'Cardiff', x: 195, y: 595, tier: 'metro', label: 'w' },
  { id: 'sou', name: 'Southampton', x: 340, y: 680, tier: 'metro', label: 's' },
  { id: 'ply', name: 'Plymouth', x: 150, y: 700, tier: 'metro', label: 's' },
];

const RAW_LINKS: [string, string][] = [
  ['abd', 'edi'], ['abd', 'gla'], ['edi', 'gla'], ['gla', 'bel'], ['edi', 'ncl'],
  ['gla', 'liv'], ['bel', 'liv'], ['ncl', 'lds'], ['lds', 'man'], ['man', 'liv'],
  ['lds', 'not'], ['man', 'bhm'], ['not', 'bhm'], ['not', 'cam'], ['bhm', 'brs'],
  ['bhm', 'lon'], ['bhm', 'cdf'], ['brs', 'cdf'], ['brs', 'lon'], ['cam', 'lon'],
  ['cam', 'ips'], ['ips', 'lon'], ['lon', 'sou'], ['sou', 'brs'], ['brs', 'ply'],
  ['ply', 'sou'],
];

function labelFor(n: RawNode): Pick<NetNode, 'lx' | 'ly' | 'anchor'> {
  const off = n.tier === 'core' ? 20 : 16;
  switch (n.label) {
    case 'n': return { lx: n.x, ly: n.y - off, anchor: 'middle' };
    case 's': return { lx: n.x, ly: n.y + off + 8, anchor: 'middle' };
    case 'e': return { lx: n.x + off, ly: n.y + 4, anchor: 'start' };
    case 'w': return { lx: n.x - off, ly: n.y + 4, anchor: 'end' };
  }
}

export const NODES: NetNode[] = RAW_NODES.map(({ label, ...n }) => ({
  ...n,
  ...labelFor({ label, ...n }),
}));

const byId = new Map(NODES.map((n) => [n.id, n]));

export const LINKS: NetLink[] = RAW_LINKS.map(([a, b]) => {
  const na = byId.get(a)!;
  const nb = byId.get(b)!;
  return {
    id: `${a}-${b}`,
    a,
    b,
    length: Math.hypot(nb.x - na.x, nb.y - na.y),
    x1: na.x,
    y1: na.y,
    x2: nb.x,
    y2: nb.y,
    mx: (na.x + nb.x) / 2,
    my: (na.y + nb.y) / 2,
  };
});

/** Map scale: roughly 1.4 km of fibre per map unit. */
export const KM_PER_UNIT = 1.4;
/** Light in fibre: ~5 microseconds per km. */
export const MS_PER_KM = 0.005;
/** Per-hop router processing / queuing estimate. */
export const MS_PER_HOP = 0.05;
