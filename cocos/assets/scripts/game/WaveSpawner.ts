/**
 * Deterministic wave and local ghost-deck generator.
 *
 * "Ghosts" are locally generated faction profiles, not recorded live players.
 * No network connection, account identity, or multiplayer server is required.
 */

import type { EnemyKind, EnemySpawn, LaneId } from './BattleTypes';

export type WaveMode = 'tutorial' | 'siege';

interface GhostFaction {
  id: string;
  label: string;
  roster: readonly EnemyKind[];
}

const GHOST_FACTIONS: readonly GhostFaction[] = [
  { id: 'northwatch', label: 'Northwatch Ghost Deck', roster: ['scout', 'brute', 'raider', 'elite'] },
  { id: 'river-covenant', label: 'River Covenant Ghost Deck', roster: ['raider', 'scout', 'siege', 'elite'] },
  { id: 'iron-coast', label: 'Iron Coast Ghost Deck', roster: ['brute', 'siege', 'raider', 'elite'] },
  { id: 'ember-clan', label: 'Ember Clan Ghost Deck', roster: ['scout', 'raider', 'brute', 'elite'] },
];

interface EnemyTemplate {
  hp: number;
  damage: number;
  attackInterval: number;
  moveSpeed: number;
  attackRange: number;
}

const ENEMY_STATS: Record<EnemyKind, EnemyTemplate> = {
  scout: { hp: 220, damage: 26, attackInterval: 1.45, moveSpeed: 0.13, attackRange: 0.075 },
  raider: { hp: 390, damage: 45, attackInterval: 1.35, moveSpeed: 0.105, attackRange: 0.08 },
  brute: { hp: 920, damage: 78, attackInterval: 1.8, moveSpeed: 0.065, attackRange: 0.09 },
  elite: { hp: 1220, damage: 104, attackInterval: 1.55, moveSpeed: 0.09, attackRange: 0.1 },
  siege: { hp: 760, damage: 132, attackInterval: 2.1, moveSpeed: 0.055, attackRange: 0.11 },
};

const TUTORIAL_WAVE_TIMES = [7, 18, 29, 39] as const;
const WARMUP_WAVE_TIMES = [12, 27, 42, 54] as const;
const CHOKE_POINT_START_SECONDS = 60;
const DEFAULT_RUN_SECONDS = 150;

function hashString(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export class WaveSpawner {
  private mode: WaveMode = 'tutorial';
  private provinceId = 'unassigned';
  private faction: GhostFaction = GHOST_FACTIONS[0];
  private nextWaveIndex = 0;
  private nextEnemyId = 1;
  private randomState = 1;
  private runEndSeconds = DEFAULT_RUN_SECONDS;

  start(mode: WaveMode, provinceId = 'unassigned', daySeed = 'local', runEndSeconds = DEFAULT_RUN_SECONDS): void {
    this.mode = mode;
    this.runEndSeconds = Number.isFinite(runEndSeconds) ? runEndSeconds : DEFAULT_RUN_SECONDS;
    this.provinceId = provinceId;
    const seed = hashString(`${mode}|${provinceId}|${daySeed}`);
    this.randomState = seed || 1;
    this.faction = GHOST_FACTIONS[seed % GHOST_FACTIONS.length];
    this.nextWaveIndex = 0;
    this.nextEnemyId = 1;
  }

  get ghostFactionLabel(): string {
    return this.faction.label;
  }

  get ghostFactionId(): string {
    return this.faction.id;
  }

  update(elapsedSeconds: number, onSpawn: (spawn: EnemySpawn) => void): void {
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) return;

    while (true) {
      const scheduledAt = this.getWaveTime(this.nextWaveIndex);
      if (scheduledAt === null || elapsedSeconds < scheduledAt) break;
      this.spawnWave(this.nextWaveIndex, onSpawn);
      this.nextWaveIndex++;
    }
  }

  private getWaveTime(waveIndex: number): number | null {
    if (this.mode === 'tutorial') {
      return TUTORIAL_WAVE_TIMES[waveIndex] ?? null;
    }
    if (waveIndex < WARMUP_WAVE_TIMES.length) {
      return WARMUP_WAVE_TIMES[waveIndex];
    }
    const chokeWaveIndex = waveIndex - WARMUP_WAVE_TIMES.length;
    let time = CHOKE_POINT_START_SECONDS;
    for (let index = 0; index < chokeWaveIndex; index++) {
      time += this.getChokeWaveInterval(index);
    }
    return time < this.runEndSeconds ? time : null;
  }

  private getChokeWaveInterval(chokeWaveIndex: number): number {
    // The cadence tightens gently, bottoming out at 8 seconds.
    return Math.max(8, 11 - Math.floor(chokeWaveIndex / 3));
  }

  private spawnWave(waveIndex: number, onSpawn: (spawn: EnemySpawn) => void): void {
    const tutorial = this.mode === 'tutorial';
    const chokeWave = !tutorial && waveIndex >= WARMUP_WAVE_TIMES.length;
    const chokeIndex = chokeWave ? waveIndex - WARMUP_WAVE_TIMES.length : 0;
    const count = tutorial ? 1 : chokeWave ? Math.min(4, 2 + Math.floor(chokeIndex / 2)) : 1 + (waveIndex % 2);
    const leadLane: LaneId = this.nextRandom() < 0.5 ? 'left' : 'right';

    for (let index = 0; index < count; index++) {
      const kind = this.pickEnemyKind(tutorial, chokeWave, chokeIndex, index);
      const template = ENEMY_STATS[kind];
      // Choke-point waves deploy in two-unit packets: vanguard and support share a lane.
      // A second packet alternates to the opposite lane, creating two-front pressure.
      const lanePacket = chokeWave ? Math.floor(index / 2) : index;
      const lane = lanePacket % 2 === 0
        ? leadLane : leadLane === 'left' ? 'right' : 'left';
      const tutorialScale = tutorial ? 0.38 : 1;
      const warmupScale = !tutorial && !chokeWave ? 0.78 : 1;
      const pressureScale = chokeWave ? 1 + Math.min(0.45, chokeIndex * 0.035) : 1;
      const spawn: EnemySpawn = {
        id: `ghost-${this.faction.id}-${this.nextEnemyId++}`,
        wave: waveIndex + 1,
        kind,
        lane: index % 2 === 0 ? lane : lane === 'left' ? 'right' : 'left',
        hp: Math.round(template.hp * tutorialScale * warmupScale * pressureScale),
        damage: Math.round(template.damage * tutorialScale * warmupScale * pressureScale),
        attackInterval: template.attackInterval,
        moveSpeed: template.moveSpeed * (tutorial ? 0.78 : 1),
        attackRange: template.attackRange,
        ghostFaction: this.faction.label,
        elite: chokeWave && (kind === 'elite' || kind === 'siege' || kind === 'brute'),
        waveSize: count,
        memberIndex: index,
      };
      onSpawn(spawn);
    }
  }

  private pickEnemyKind(tutorial: boolean, chokeWave: boolean, chokeIndex: number, offset: number): EnemyKind {
    if (tutorial) return 'scout';
    if (!chokeWave) return offset === 0 ? 'scout' : 'raider';

    // Choke waves use readable combined-arms packets rather than unrelated random units.
    // Even slots form the vanguard; odd slots add a ranged siege/support escort.
    if (offset === 0) return chokeIndex % 2 === 0 ? 'elite' : 'brute';
    if (offset % 2 === 1) return chokeIndex % 4 === 0 && offset === 1 ? 'raider' : 'siege';

    // Additional vanguards keep the selected ghost faction's roster identity.
    const roster = this.faction.roster;
    return roster[(chokeIndex + offset) % roster.length];
  }

  private nextRandom(): number {
    // Mulberry32-style deterministic PRNG.
    let value = this.randomState += 0x6D2B79F5;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}
