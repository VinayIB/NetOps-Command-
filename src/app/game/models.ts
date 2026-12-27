export type NodeTier = 'core' | 'metro';
export type LabelSide = 'n' | 's' | 'e' | 'w';

/** A Point of Presence (PoP) on the backbone. */
export interface NetNode {
  id: string;
  name: string;
  x: number;
  y: number;
  tier: NodeTier;
  /** Pre-computed label placement. */
  lx: number;
  ly: number;
  anchor: 'start' | 'middle' | 'end';
}

/** A fibre link between two PoPs (undirected). */
export interface NetLink {
  id: string;
  a: string;
  b: string;
  /** Length in map units (pixels). */
  length: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  mx: number;
  my: number;
}

export type LinkState = 'up' | 'cut' | 'repairing';

export interface LinkStatus {
  state: LinkState;
  /** Repair progress 0..1 */
  progress: number;
}

export interface NodeStatus {
  /** Load percentage 0..100 */
  load: number;
  /** Seconds remaining offline (0 = online). */
  downFor: number;
}

export type PacketKind = 'data' | 'voice';

export interface Packet {
  id: number;
  kind: PacketKind;
  src: string;
  dst: string;
  path: string[];
  seg: number;
  t: number;
  x: number;
  y: number;
}

export interface Threat {
  id: number;
  x: number;
  y: number;
  target: string;
  speed: number;
}

export interface FloatText {
  id: number;
  x: number;
  y: number;
  text: string;
  cls: string;
  age: number;
}

export type LogLevel = 'info' | 'ok' | 'warn' | 'alert';

export interface LogEntry {
  id: number;
  time: string;
  text: string;
  level: LogLevel;
}

export interface RouteInsight {
  reachable: boolean;
  names: string[];
  linkIds: Set<string>;
  hops: number;
  km: number;
  ms: number;
}

export type GamePhase = 'idle' | 'running' | 'paused' | 'over';
export type GameMode = 'arcade' | 'sandbox';
