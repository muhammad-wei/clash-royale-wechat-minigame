import { _decorator, Component, Graphics, Color, Node, UITransform, Label, Vec3, sys, Game, game, ImageAsset, Sprite, SpriteFrame, resources } from 'cc';
import { AppLifecyclePause } from './game/AppLifecyclePause';
import { AdManager } from './game/AdManager';
import { BattleManager } from './game/BattleManager';
import { RewardedBattleHooks } from './game/RewardedBattleHooks';
import { ProvinceLeaderboard } from './game/ProvinceLeaderboard';
import { getBattleUnitSpriteDefinition } from './game/BattleSpriteCatalog';
import type { RewardedResult } from './game/AdManager';
import { CARD_BY_ID } from './game/DeckAndCardData';
import { createBattleChallengeId, getAttackRecoveryProgress, getAttackWindupProgress, getEnemyVisualMark, getLastStandTouchAction, getLaneThreatSummary, getProvincePickerSelection, getResultTouchAction, getTowerHealthStatus, isPauseControlHit, parseBattleChallengeId, resolveBattleChallengeSeed } from './game/BattleTypes';
import type { BattleChallengeSeed, LaneId, BattleEvent, CombatUnit, BattleTower } from './game/BattleTypes';

const { ccclass } = _decorator;

interface MiniGameLaunchOptions {
  query?: Record<string, unknown>;
}

interface MiniGameLifecycleApi {
  getLaunchOptionsSync?: () => MiniGameLaunchOptions;
  getEnterOptionsSync?: () => MiniGameLaunchOptions;
  onShow?: (callback: (options?: MiniGameLaunchOptions) => void) => void;
  offShow?: (callback: (options?: MiniGameLaunchOptions) => void) => void;
}

interface UnitDeathVisualEffect {
  id: number;
  side: 'player' | 'enemy';
  lane: LaneId;
  progress: number;
  elapsed: number;
  duration: number;
}

interface ProjectileVisualEffect {
  id: number;
  lane: LaneId;
  attackerSide: 'player' | 'enemy';
  attackerUnitId?: number;
  fromProgress: number;
  toProgress: number;
  targetKind: 'unit' | 'tower';
  targetUnitId?: number;
  targetTowerId?: BattleTower['id'];
  attackerTowerId?: BattleTower['id'];
  elapsed: number;
  duration: number;
}

interface CombatVisualEffect {
  id: number;
  lane: LaneId;
  attackerSide: 'player' | 'enemy';
  attackStyle: 'melee' | 'spell' | 'impact';
  fromProgress: number;
  toProgress: number;
  targetKind: 'unit' | 'tower';
  targetUnitId?: number;
  targetTowerId?: BattleTower['id'];
  elapsed: number;
  duration: number;
  damage: number;
}

interface DamageNumberVisualEffect {
  id: number;
  kind: 'damage' | 'heal';
  lane: LaneId;
  attackerSide: 'player' | 'enemy';
  targetUnitId?: number;
  targetTowerId?: BattleTower['id'];
  progress: number;
  damage: number;
  elapsed: number;
  duration: number;
}

interface TowerDamageVisualEffect {
  id: number;
  towerId: BattleTower['id'];
  elapsed: number;
  duration: number;
}

/**
 * Runtime-generated playable battlefield. Attach to the scene Canvas node.
 * The renderer is vector-first and can overlay catalogued prototype sprites.
 * Missing or failed art resources always retain the vector presentation fallback.
 */
@ccclass('BattleSceneController')
export class BattleSceneController extends Component {
  private battle!: BattleManager;
  private miniGameApi: MiniGameLifecycleApi | null = null;
  private provinceBoard!: ProvinceLeaderboard;
  private pendingChallenge: BattleChallengeSeed | null = null;
  private provinceBoardOpen = false;
  private challengeNoticeText = '';
  private challengeNoticeRemaining = 0;
  private readonly lifecyclePause = new AppLifecyclePause();
  private readonly rewardedHooks = new RewardedBattleHooks(AdManager.instance);
  private unsubscribeBattleEvents: (() => void) | null = null;
  private rewardRequestBusy = false;
  private rewardFeedbackText = '';
  private rewardFeedbackRemaining = 0;
  private deploymentFeedbackText = '';
  private deploymentFeedbackRemaining = 0;
  private graphics: any;
  private backgroundGraphics: any;
  private characterSpriteLayer!: Node;
  private readonly characterSpriteFrames = new Map<string, SpriteFrame>();
  private readonly pendingCharacterSpriteLoads = new Set<string>();
  private readonly characterSprites = new Map<number, { node: Node; sprite: Sprite }>();
  private sceneDestroyed = false;
  private labels = new Map<string, any>();
  private readonly previousUnitProgress = new Map<number, number>();
  private readonly movingUnitIds = new Set<number>();
  private selectedCard: string | null = null;
  private selectedCardSource: 'hand' | 'reserve' = 'hand';
  private provincePicker = false;
  private lastStandPrompt = false;
  private resultChestText = '';
  private projectileEffects: ProjectileVisualEffect[] = [];
  private visualEffects: CombatVisualEffect[] = [];
  private damageNumbers: DamageNumberVisualEffect[] = [];
  private nextVisualEffectId = 1;
  private nextDamageNumberId = 1;
  private visualClock = 0;
  private deathEffects: UnitDeathVisualEffect[] = [];
  private nextDeathEffectId = 1;
  private towerDamageEffects: TowerDamageVisualEffect[] = [];
  private nextTowerDamageEffectId = 1;
  private waveAlertText = '';
  private waveAlertRemaining = 0;
  private touchHandler = (event: any) => this.handleTouch(event);
  private miniGameShowHandler = (options?: MiniGameLaunchOptions) => this.handleMiniGameShow(options);

  onLoad(): void {
    const storage = {
      getItem: (key: string) => sys.localStorage.getItem(key),
      setItem: (key: string, value: string) => sys.localStorage.setItem(key, value),
    };
    this.battle = new BattleManager({ storage });
    this.provinceBoard = new ProvinceLeaderboard(storage);
    this.miniGameApi = (globalThis as unknown as { wx?: MiniGameLifecycleApi }).wx ?? null;
    this.pendingChallenge = this.readIncomingChallenge(this.miniGameApi);
    this.miniGameApi?.onShow?.(this.miniGameShowHandler);
    AdManager.instance.configure({ wxApi: this.miniGameApi as never, storage });
    this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
    this.node.getComponent(UITransform)!.setContentSize(750, 1334);
    const background = new Node('BattlefieldBackgroundLayer');
    background.addComponent(UITransform).setContentSize(750, 1334);
    this.node.addChild(background);
    this.backgroundGraphics = background.addComponent(Graphics);

    // Character sprites sit above the cached arena but below dynamic health bars and combat overlays.
    this.characterSpriteLayer = new Node('BattlefieldCharacterSpriteLayer');
    this.characterSpriteLayer.addComponent(UITransform).setContentSize(750, 1334);
    this.node.addChild(this.characterSpriteLayer);

    const art = new Node('BattlefieldDynamicLayer');
    art.addComponent(UITransform).setContentSize(750, 1334);
    this.node.addChild(art);
    this.graphics = art.addComponent(Graphics);
    this.loadBattleSpriteAssets();

    // Draw the immutable arena once. Only the dynamic layer is cleared every frame.
    const dynamicGraphics = this.graphics;
    this.graphics = this.backgroundGraphics;
    this.drawBackdrop();
    this.graphics = dynamicGraphics;

    this.node.on(Node.EventType.TOUCH_END, this.touchHandler, this);
    game.on(Game.EVENT_HIDE, this.handleAppHide, this);
    game.on(Game.EVENT_SHOW, this.handleAppShow, this);

    this.unsubscribeBattleEvents = this.battle.onEvent((event: BattleEvent) => {
      if (event.type === 'province-selection-required') {
        if (this.pendingChallenge) this.applyPendingChallenge();
        else this.provincePicker = true;
      }
      if (event.type === 'last-stand-offer') this.lastStandPrompt = true;
      if (event.type === 'projectile-launched') this.addProjectileEffect(event);
      if (event.type === 'combat-hit') this.addCombatEffect(event);
      if (event.type === 'unit-healed') this.addHealingEffect(event);
      if (event.type === 'unit-deployed') {
        this.deploymentFeedbackText = '已使用 ' + this.cardName(event.cardId)
          + ' · ' + (event.lane === 'left' ? '左路' : '右路');
        this.deploymentFeedbackRemaining = 1.5;
      }
      if (event.type === 'tower-damaged') this.addTowerDamageEffect(event.towerId);
      if (event.type === 'unit-died') this.addDeathEffect(event);
      if (event.type === 'wave-spawned') {
        this.waveAlertText = event.elite ? '精英敌军来袭！' : '第 ' + event.wave + ' 波敌军来袭';
        this.waveAlertRemaining = event.elite ? 2.4 : 1.8;
      }
      if (event.type === 'stage-changed' && event.stage === 'choke-point') {
        this.waveAlertText = '隘口攻势开始！';
        this.waveAlertRemaining = 2.6;
      }
      if (event.type === 'match-ended') {
        const contribution = event.result.kind === 'victory' ? 3
          : event.result.kind === 'draw' ? 2 : 1;
        this.provinceBoard.addContribution(this.battle.provinceId, contribution);
        this.lastStandPrompt = false;
        this.selectedCard = null;
        this.selectedCardSource = 'hand';
        this.projectileEffects.length = 0;
        this.visualEffects.length = 0;
        this.damageNumbers.length = 0;
        this.deathEffects.length = 0;
        this.towerDamageEffects.length = 0;
      }
    });

    if (!this.battle.tutorialCompleted) {
      this.battle.startTutorial();
    } else if (this.pendingChallenge) {
      this.applyPendingChallenge();
    } else if (this.battle.provinceId === 'unassigned') {
      this.provincePicker = true;
    }
    this.render();
  }

  onDestroy(): void {
    this.sceneDestroyed = true;
    this.characterSprites.clear();
    this.characterSpriteFrames.clear();
    this.pendingCharacterSpriteLoads.clear();
    this.node.off(Node.EventType.TOUCH_END, this.touchHandler, this);
    this.miniGameApi?.offShow?.(this.miniGameShowHandler);
    this.miniGameApi = null;
    game.off(Game.EVENT_HIDE, this.handleAppHide, this);
    game.off(Game.EVENT_SHOW, this.handleAppShow, this);
    this.unsubscribeBattleEvents?.();
    this.unsubscribeBattleEvents = null;
  }

  private loadBattleSpriteAssets(): void {
    for (const side of ['player', 'enemy'] as const) {
      const definition = getBattleUnitSpriteDefinition({
        cardId: 'squire',
        side,
        isBuilding: false,
      });
      if (!definition
        || this.characterSpriteFrames.has(definition.resourcePath)
        || this.pendingCharacterSpriteLoads.has(definition.resourcePath)) {
        continue;
      }

      this.pendingCharacterSpriteLoads.add(definition.resourcePath);
      resources.load(definition.resourcePath, ImageAsset, (error, imageAsset) => {
        this.pendingCharacterSpriteLoads.delete(definition.resourcePath);
        if (this.sceneDestroyed || error || !imageAsset) {
          // Missing faction skin keeps the existing vector renderer as a safe fallback.
          return;
        }
        try {
          const spriteFrame = SpriteFrame.createWithImage(imageAsset);
          this.characterSpriteFrames.set(definition.resourcePath, spriteFrame);
          this.render();
        } catch {
          // A failed/unsupported asset remains a vector-only unit; battle play must continue.
          this.characterSpriteFrames.delete(definition.resourcePath);
        }
      });
    }
  }

  private syncCharacterSprites(units: readonly CombatUnit[]): void {
    if (!this.characterSpriteLayer) return;
    const activeSpriteIds = new Set<number>();

    for (const unit of units) {
      const definition = getBattleUnitSpriteDefinition(unit);
      if (!definition) continue;
      const spriteFrame = this.characterSpriteFrames.get(definition.resourcePath);
      if (!spriteFrame) continue;
      activeSpriteIds.add(unit.id);

      let entry = this.characterSprites.get(unit.id);
      if (!entry) {
        const node = new Node('CharacterSprite_' + unit.id);
        const transform = node.addComponent(UITransform);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        transform.setContentSize(definition.width, definition.height);
        this.characterSpriteLayer.addChild(node);
        entry = { node, sprite };
        this.characterSprites.set(unit.id, entry);
      }

      entry.sprite.spriteFrame = spriteFrame;
      const pose = this.getUnitVisualPose(unit, this.movingUnitIds.has(unit.id));
      entry.node.setPosition(pose.x, pose.y, 0);
      // Match the vector renderer's vertical facing convention: enemy art looks back toward the player.
      entry.node.setScale(1, pose.facing, 1);
      entry.node.active = true;
    }

    for (const [unitId, entry] of this.characterSprites) {
      if (activeSpriteIds.has(unitId)) continue;
      entry.node.destroy();
      this.characterSprites.delete(unitId);
    }
  }

  private getUnitVisualPose(
    unit: CombatUnit,
    walking: boolean,
  ): { x: number; y: number; facing: number; step: number; attackRecovery: number } {
    const basePosition = this.unitPosition(unit);
    const facing = unit.side === 'player' ? 1 : -1;
    const attackRecovery = getAttackRecoveryProgress(unit.attackCooldown, unit.attackInterval);
    const lunge = !unit.isBuilding && unit.role !== 'support' ? attackRecovery * 3.5 : 0;
    const gait = this.visualClock * 11 + unit.id * 1.73;
    const step = walking ? Math.sin(gait) * 2.2 : 0;
    const bob = walking ? Math.abs(Math.sin(gait)) * 2.2 : Math.sin(gait * 0.45) * 0.6;
    return {
      x: basePosition.x + (walking ? Math.sin(gait) * 0.8 : 0) + facing * lunge,
      y: basePosition.y + bob,
      facing,
      step,
      attackRecovery,
    };
  }

  private readIncomingChallenge(api: MiniGameLifecycleApi | null): BattleChallengeSeed | null {
    let enterQuery: unknown = null;
    let launchQuery: unknown = null;
    try {
      enterQuery = api?.getEnterOptionsSync?.()?.query;
    } catch {
      // Continue to the launch-options fallback if this SDK method is unavailable.
    }
    try {
      launchQuery = api?.getLaunchOptionsSync?.()?.query;
    } catch {
      // A malformed or unavailable launch record does not invalidate a valid enter query.
    }
    return resolveBattleChallengeSeed(enterQuery, launchQuery);
  }

  private handleMiniGameShow(options?: MiniGameLaunchOptions): void {
    const challenge = parseBattleChallengeId(options?.query?.challengeId);
    if (!challenge || !this.battle) return;
    this.pendingChallenge = challenge;
    if (this.battle.phase === 'battle' || this.battle.phase === 'paused' || this.battle.phase === 'result') {
      this.challengeNoticeText = '好友挑战已收到 · 下一局使用';
      this.challengeNoticeRemaining = 5;
    } else {
      this.applyPendingChallenge();
    }
    this.render();
  }

  private applyPendingChallenge(): void {
    if (!this.pendingChallenge) return;
    this.battle.selectProvince(this.pendingChallenge.provinceId);
    this.provincePicker = false;
    this.challengeNoticeText = '好友挑战已载入 · ' + this.pendingChallenge.daySeed;
    this.challengeNoticeRemaining = 5;
  }

  private localChallengeDay(): string {
    const date = new Date();
    return date.getFullYear() + '-'
      + String(date.getMonth() + 1).padStart(2, '0') + '-'
      + String(date.getDate()).padStart(2, '0');
  }

  private startDefenseRunFromMenu(): void {
    const challenge = this.pendingChallenge;
    if (challenge) {
      this.battle.startDefenseRun(challenge.provinceId, challenge.daySeed);
      this.pendingChallenge = null;
      this.challengeNoticeText = '本场使用好友挑战种子';
      this.challengeNoticeRemaining = 3;
      return;
    }
    this.battle.startDefenseRun();
  }

  private shareCurrentChallenge(): void {
    const provinceId = this.battle.provinceId;
    const daySeed = this.pendingChallenge?.daySeed ?? this.localChallengeDay();
    const challengeId = createBattleChallengeId(provinceId, daySeed);
    if (!challengeId) {
      this.rewardFeedbackText = '当前阵营暂不支持挑战分享';
      this.rewardFeedbackRemaining = 2.6;
      return;
    }
    const provinceName = provinceId === 'east-china' ? '华东'
      : provinceId === 'south-china' ? '华南' : '华北';
    const shared = this.rewardedHooks.shareChallenge(
      challengeId, '一起守护' + provinceName + ' · Clash Kingdom',
    );
    this.rewardFeedbackText = shared ? '已打开好友挑战分享' : '当前环境暂不支持分享';
    this.rewardFeedbackRemaining = 2.6;
  }

  private handleAppHide(): void {
    if (!this.battle) return;
    if (this.lifecyclePause.onHide(this.battle)) {
      this.selectedCard = null;
      this.selectedCardSource = 'hand';
    }
  }

  private handleAppShow(): void {
    if (!this.battle) return;
    // Foreground restoration is deliberately not a resume action.
    this.lifecyclePause.onShow(this.battle);
    this.render();
  }

  update(dt: number): void {
    this.battle.update(dt);
    const visualDt = this.battle.phase === 'paused' || !Number.isFinite(dt)
      ? 0 : Math.max(0, Math.min(dt, 0.1));
    this.visualClock += visualDt;
    this.waveAlertRemaining = Math.max(0, this.waveAlertRemaining - visualDt);
    if (this.waveAlertRemaining === 0) this.waveAlertText = '';
    this.rewardFeedbackRemaining = Math.max(0, this.rewardFeedbackRemaining - visualDt);
    if (this.rewardFeedbackRemaining === 0) this.rewardFeedbackText = '';
    this.challengeNoticeRemaining = Math.max(0, this.challengeNoticeRemaining - visualDt);
    if (this.challengeNoticeRemaining === 0) this.challengeNoticeText = '';
    this.deploymentFeedbackRemaining = Math.max(0, this.deploymentFeedbackRemaining - visualDt);
    if (this.deploymentFeedbackRemaining === 0) this.deploymentFeedbackText = '';
    for (const effect of this.projectileEffects) effect.elapsed += visualDt;
    this.projectileEffects = this.projectileEffects.filter((effect) => effect.elapsed < effect.duration);
    for (const effect of this.visualEffects) effect.elapsed += visualDt;
    this.visualEffects = this.visualEffects.filter((effect) => effect.elapsed < effect.duration);
    for (const effect of this.damageNumbers) effect.elapsed += visualDt;
    this.damageNumbers = this.damageNumbers.filter((effect) => effect.elapsed < effect.duration);
    for (const effect of this.deathEffects) effect.elapsed += visualDt;
    this.deathEffects = this.deathEffects.filter((effect) => effect.elapsed < effect.duration);
    for (const effect of this.towerDamageEffects) effect.elapsed += visualDt;
    this.towerDamageEffects = this.towerDamageEffects.filter((effect) => effect.elapsed < effect.duration);
    this.render();
  }

  private addTowerDamageEffect(towerId: BattleTower['id']): void {
    this.towerDamageEffects.push({
      id: this.nextTowerDamageEffectId++,
      towerId,
      elapsed: 0,
      duration: 0.48,
    });
    if (this.towerDamageEffects.length > 12) {
      this.towerDamageEffects.splice(0, this.towerDamageEffects.length - 12);
    }
  }

  private addDeathEffect(event: Extract<BattleEvent, { type: 'unit-died' }>): void {
    this.deathEffects.push({
      id: this.nextDeathEffectId++,
      side: event.side,
      lane: event.lane,
      progress: event.progress,
      elapsed: 0,
      duration: 0.36,
    });
    if (this.deathEffects.length > 24) this.deathEffects.splice(0, this.deathEffects.length - 24);
  }

  private addProjectileEffect(event: Extract<BattleEvent, { type: 'projectile-launched' }>): void {
    this.projectileEffects.push({
      id: event.projectileId,
      lane: event.lane,
      attackerSide: event.attackerSide,
      attackerUnitId: event.attackerUnitId,
      fromProgress: event.fromProgress,
      toProgress: event.toProgress,
      targetKind: event.targetKind,
      targetUnitId: event.targetUnitId,
      targetTowerId: event.targetTowerId,
      attackerTowerId: event.attackerTowerId,
      elapsed: 0,
      duration: event.travelSeconds,
    });
    if (this.projectileEffects.length > 48) this.projectileEffects.splice(0, this.projectileEffects.length - 48);
  }

  private addCombatEffect(event: Extract<BattleEvent, { type: 'combat-hit' }>): void {
    const duration = event.attackStyle === 'spell' ? 0.42
      : event.attackStyle === 'impact' ? 0.18 : 0.2;
    this.visualEffects.push({
      id: this.nextVisualEffectId++,
      lane: event.lane,
      attackerSide: event.attackerSide,
      attackStyle: event.attackStyle,
      fromProgress: event.fromProgress,
      toProgress: event.toProgress,
      targetKind: event.targetKind,
      targetUnitId: event.targetUnitId,
      targetTowerId: event.targetTowerId,
      elapsed: 0,
      duration,
      damage: event.damage,
    });
    if (this.visualEffects.length > 48) this.visualEffects.splice(0, this.visualEffects.length - 48);
    this.damageNumbers.push({
      id: this.nextDamageNumberId++,
      kind: 'damage',
      lane: event.lane,
      attackerSide: event.attackerSide,
      targetUnitId: event.targetUnitId,
      targetTowerId: event.targetTowerId,
      progress: event.toProgress,
      damage: event.damage,
      elapsed: 0,
      duration: 0.68,
    });
    if (this.damageNumbers.length > 24) this.damageNumbers.splice(0, this.damageNumbers.length - 24);
  }

  private addHealingEffect(event: Extract<BattleEvent, { type: 'unit-healed' }>): void {
    this.damageNumbers.push({
      id: this.nextDamageNumberId++,
      kind: 'heal',
      lane: event.lane,
      attackerSide: 'player',
      targetUnitId: event.targetUnitId,
      progress: event.progress,
      damage: event.amount,
      elapsed: 0,
      duration: 0.82,
    });
    if (this.damageNumbers.length > 24) {
      this.damageNumbers.splice(0, this.damageNumbers.length - 24);
    }
  }

  private progressPoint(lane: LaneId, progress: number): { x: number; y: number } {
    return {
      x: lane === 'left' ? -158 : 158,
      y: 410 - Math.max(0, Math.min(1, progress)) * 570,
    };
  }

  private towerPoint(id: BattleTower['id']): { x: number; y: number } {
    if (id === 'king') return { x: 0, y: -187 };
    return { x: id === 'princess-left' ? -158 : 158, y: -113 };
  }

  private ring(x: number, y: number, radius: number, color: any, width = 2): void {
    const g = this.graphics;
    g.lineWidth = width;
    g.strokeColor = color;
    g.circle(x, y, radius);
    g.stroke();
  }

  private drawProjectileEffects(): void {
    const snapshot = this.battle.getSnapshot();
    for (const projectile of this.projectileEffects) {
      const attackingUnits = projectile.attackerSide === 'player'
        ? snapshot.playerUnits : snapshot.enemyUnits;
      const attacker = projectile.attackerUnitId === undefined
        ? undefined : attackingUnits.find((unit) => unit.id === projectile.attackerUnitId);
      const start = projectile.attackerTowerId
        ? this.towerPoint(projectile.attackerTowerId)
        : attacker
          ? this.unitPosition(attacker)
          : this.progressPoint(projectile.lane, projectile.fromProgress);
      const targetUnits = projectile.attackerSide === 'player'
        ? snapshot.enemyUnits : snapshot.playerUnits;
      const movingTarget = projectile.targetUnitId === undefined
        ? undefined : targetUnits.find((unit) => unit.id === projectile.targetUnitId);
      const end = projectile.targetTowerId
        ? this.towerPoint(projectile.targetTowerId)
        : this.progressPoint(projectile.lane, movingTarget?.progress ?? projectile.toProgress);
      const progress = Math.max(0, Math.min(1, projectile.elapsed / projectile.duration));
      const color = projectile.attackerSide === 'player'
        ? new Color(140, 221, 255)
        : new Color(255, 153, 121);
      const impactColor = projectile.attackerSide === 'player'
        ? new Color(203, 241, 255)
        : new Color(255, 203, 149);
      const trailProgress = Math.max(0, progress - 0.2);
      const tailX = start.x + (end.x - start.x) * trailProgress;
      const tailY = start.y + (end.y - start.y) * trailProgress;
      const headX = start.x + (end.x - start.x) * progress;
      const headY = start.y + (end.y - start.y) * progress;
      this.line(tailX, tailY, headX, headY, color, 4);
      this.circle(headX, headY, 4, impactColor);
      const angle = Math.atan2(end.y - start.y, end.x - start.x);
      const arrowLength = 7;
      const arrowWidth = 4;
      const backX = headX - Math.cos(angle) * arrowLength;
      const backY = headY - Math.sin(angle) * arrowLength;
      this.polygon([
        [headX + Math.cos(angle) * 2, headY + Math.sin(angle) * 2],
        [backX + Math.cos(angle + Math.PI / 2) * arrowWidth, backY + Math.sin(angle + Math.PI / 2) * arrowWidth],
        [backX + Math.cos(angle - Math.PI / 2) * arrowWidth, backY + Math.sin(angle - Math.PI / 2) * arrowWidth],
      ], impactColor);
      if (progress < 0.12) this.ring(start.x, start.y, 5 + progress * 52, color, 2);
    }
  }

  private drawDamageNumbers(used: Set<string>): void {
    const snapshot = this.battle.getSnapshot();
    const poolSize = 24;
    for (const effect of this.damageNumbers) {
      const targetUnits = effect.kind === 'heal'
        ? snapshot.playerUnits
        : effect.attackerSide === 'player' ? snapshot.enemyUnits : snapshot.playerUnits;
      const target = effect.targetUnitId === undefined
        ? undefined : targetUnits.find((unit) => unit.id === effect.targetUnitId);
      const point = effect.targetTowerId
        ? this.towerPoint(effect.targetTowerId)
        : target
          ? this.unitPosition(target)
          : this.progressPoint(effect.lane, effect.progress);
      const progress = Math.max(0, Math.min(1, effect.elapsed / effect.duration));
      const rise = progress * 28;
      const sideOffset = ((effect.id % 3) - 1) * 13;
      const color = effect.kind === 'heal'
        ? (progress > 0.72 ? new Color(141, 202, 142) : new Color(195, 255, 185))
        : effect.attackerSide === 'player'
          ? (progress > 0.72 ? new Color(167, 217, 235) : new Color(236, 249, 255))
          : (progress > 0.72 ? new Color(235, 167, 141) : new Color(255, 231, 216));
      const key = 'damage-pop-' + (effect.id % poolSize);
      const numberText = (effect.kind === 'heal' ? '+' : '-') + Math.round(effect.damage);
      this.label(key, numberText,
        point.x + sideOffset + 18, point.y + 24 + rise,
        18, color, 74, 32);
      used.add(key);
    }
  }

  private drawCombatEffects(): void {
    for (const effect of this.visualEffects) {
      const start = this.progressPoint(effect.lane, effect.fromProgress);
      const end = effect.targetTowerId
        ? this.towerPoint(effect.targetTowerId)
        : this.progressPoint(effect.lane, effect.toProgress);
      const progress = Math.max(0, Math.min(1, effect.elapsed / effect.duration));
      const color = effect.attackerSide === 'player'
        ? new Color(140, 221, 255)
        : new Color(255, 153, 121);
      const impactColor = effect.attackerSide === 'player'
        ? new Color(203, 241, 255)
        : new Color(255, 203, 149);

      if (effect.attackStyle === 'spell') {
        const radius = 10 + progress * 42;
        this.ring(end.x, end.y, radius, color, 4);
        this.ring(end.x, end.y, radius * 0.55, impactColor, 2);
        for (let ray = 0; ray < 8; ray++) {
          const angle = (Math.PI * 2 * ray) / 8;
          const inner = radius * 0.65;
          const outer = radius + 8;
          this.line(end.x + Math.cos(angle) * inner, end.y + Math.sin(angle) * inner,
            end.x + Math.cos(angle) * outer, end.y + Math.sin(angle) * outer, impactColor, 2);
        }
      } else if (effect.attackStyle === 'impact') {
        const radius = 8 + progress * 18;
        this.ring(end.x, end.y, radius, impactColor, 3);
        this.circle(end.x, end.y, Math.max(2, 7 - progress * 5), color);
      } else {
        const extent = 7 + progress * 10;
        this.line(end.x - extent, end.y - extent, end.x + extent, end.y + extent, impactColor, 4);
        this.line(end.x - extent, end.y + extent, end.x + extent, end.y - extent, color, 3);
        this.circle(end.x, end.y, 4 + progress * 8, impactColor);
      }

      if (effect.targetKind === 'tower' && progress > 0.5) {
        this.ring(end.x, end.y, 22 + (progress - 0.5) * 22, impactColor, 3);
      }
    }

    // A brief team-colored burst remains after a unit is removed from simulation.
    for (const effect of this.deathEffects) {
      const point = this.progressPoint(effect.lane, effect.progress);
      const progress = Math.max(0, Math.min(1, effect.elapsed / effect.duration));
      const color = effect.side === 'player'
        ? new Color(151, 218, 244)
        : new Color(244, 143, 113);
      const radius = 5 + progress * 25;
      this.ring(point.x, point.y, radius, color, Math.max(1, 3 - progress * 2));
      for (let ray = 0; ray < 6; ray++) {
        const angle = (Math.PI * 2 * ray) / 6;
        const inner = radius * 0.62;
        const outer = radius + 6;
        this.line(point.x + Math.cos(angle) * inner, point.y + Math.sin(angle) * inner,
          point.x + Math.cos(angle) * outer, point.y + Math.sin(angle) * outer, color, 2);
      }
    }
  }

  private label(key: string, value: string, x: number, y: number, size = 24, color: any = new Color(245, 245, 238), width = 420, height = 54): void {
    let label = this.labels.get(key);
    if (!label) {
      const node = new Node('Text_' + key);
      node.addComponent(UITransform).setContentSize(width, height);
      label = node.addComponent(Label);
      label.fontSize = size;
      label.lineHeight = size + 8;
      this.node.addChild(node);
      this.labels.set(key, label);
    }
    label.string = value;
    label.fontSize = size;
    label.color = color;
    label.node.setPosition(new Vec3(x, y, 1));
    label.node.active = true;
  }

  private hideUnusedLabels(used: Set<string>): void {
    for (const [key, label] of this.labels) label.node.active = used.has(key);
  }

  private box(x: number, y: number, w: number, h: number, color: any, radius = 14): void {
    this.graphics.fillColor = color;
    this.graphics.roundRect(x, y, w, h, radius);
    this.graphics.fill();
  }

  private circle(x: number, y: number, radius: number, color: any): void {
    this.graphics.fillColor = color;
    this.graphics.circle(x, y, radius);
    this.graphics.fill();
  }

  private ellipse(x: number, y: number, radiusX: number, radiusY: number, color: any): void {
    this.graphics.fillColor = color;
    this.graphics.ellipse(x, y, radiusX, radiusY);
    this.graphics.fill();
  }

  private cardName(cardId: string): string {
    const names: Record<string, string> = {
      'squire': '新兵',
      'shieldbearer': '盾卫',
      'ranger': '游侠',
      'longbow': '长弓手',
      'spear-trio': '长矛小队',
      'bombardier': '轰击手',
      'bridge-runner': '桥头先锋',
      'field-medic': '战地医师',
      'ballista': '床弩',
      'frost-turret': '寒霜炮塔',
      'tempest-titan': '风暴巨人',
      'meteor-fall': '陨星术',
    };
    return names[cardId] ?? CARD_BY_ID.get(cardId)?.name ?? cardId;
  }

  private drawHealthBar(x: number, y: number, width: number, ratio: number): void {
    this.box(x - width / 2, y, width, 8, new Color(35, 42, 45), 4);
    this.box(x - width / 2, y, width * Math.max(0, Math.min(1, ratio)), 8,
      ratio > 0.5 ? new Color(105, 210, 137) : new Color(237, 104, 83), 4);
  }

  private unitPosition(unit: CombatUnit): { x: number; y: number } {
    // Stable formation offsets prevent same-lane units and their health bars from stacking.
    const laneCenter = unit.lane === 'left' ? -158 : 158;
    const formationOffsets = [-18, -9, 0, 9, 18];
    const formationIndex = (unit.id * 7) % formationOffsets.length;
    const yStagger = ((unit.id * 7) % 3 - 1) * 5;
    return {
      x: laneCenter + formationOffsets[formationIndex],
      y: 410 - unit.progress * 570 + yStagger,
    };
  }

  private line(x1: number, y1: number, x2: number, y2: number, color: any, width = 2): void {
    const g = this.graphics;
    g.lineWidth = width;
    g.strokeColor = color;
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }

  private polygon(points: number[][], color: any): void {
    const g = this.graphics;
    if (points.length < 3) return;
    g.fillColor = color;
    g.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
    g.close();
    g.fill();
  }

  private drawBackdrop(): void {
    // Layered grassland, deliberately drawn in the runtime to avoid external art dependencies.
    this.box(-375, -667, 750, 1334, new Color(18, 35, 42), 0);
    this.box(-354, -330, 708, 820, new Color(33, 69, 59), 28);
    this.box(-342, -318, 684, 796, new Color(69, 119, 83), 24);
    this.box(-330, -306, 660, 772, new Color(79, 133, 91), 20);

    // Two broad, readable deployment lanes.
    for (const x of [-158, 158]) {
      this.box(x - 39, -292, 78, 720, new Color(78, 91, 72), 22);
      this.box(x - 33, -288, 66, 712, new Color(154, 139, 100), 20);
      this.box(x - 25, -284, 50, 704, new Color(177, 158, 112), 18);
      this.line(x, -276, x, -18, new Color(205, 190, 145), 2);
      this.line(x, 82, x, 405, new Color(205, 190, 145), 2);
    }

    // River, banks and subtle water highlights.
    this.box(-334, 8, 668, 72, new Color(48, 91, 91), 8);
    this.box(-334, 14, 668, 58, new Color(54, 126, 145), 5);
    this.box(-334, 11, 668, 5, new Color(128, 166, 135), 2);
    this.box(-334, 70, 668, 6, new Color(128, 166, 135), 2);
    for (let i = 0; i < 8; i++) {
      const x = -292 + i * 82;
      this.line(x, 28 + (i % 2) * 13, x + 28, 28 + (i % 2) * 13,
        new Color(119, 178, 177), 2);
    }

    // Stone bridges sit above the water and visually connect both lane paths.
    for (const x of [-158, 158]) {
      this.box(x - 57, 4, 114, 72, new Color(62, 72, 68), 9);
      this.box(x - 52, 8, 104, 64, new Color(174, 151, 111), 7);
      this.box(x - 47, 12, 94, 56, new Color(196, 174, 133), 5);
      for (let i = 0; i < 5; i++) {
        this.box(x - 44 + i * 22, 15, 15, 50, new Color(177, 153, 115), 2);
        this.line(x - 41 + i * 22, 18, x - 41 + i * 22, 61, new Color(214, 194, 153), 1);
      }
      this.box(x - 60, 0, 120, 7, new Color(92, 105, 94), 3);
      this.box(x - 60, 73, 120, 7, new Color(92, 105, 94), 3);
    }

    // Grass tufts, small stones and shrubs; fixed positions keep every device deterministic.
    const tufts = [
      [-292, 340], [-270, 250], [-300, 160], [-286, 18], [-292, -105], [-286, -260],
      [-224, 300], [-226, 150], [-225, -20], [-230, -260], [225, 300], [228, 145],
      [230, -20], [226, -250], [292, 340], [288, 240], [292, 112], [295, -120], [290, -260],
      [-90, 365], [72, 365], [-92, -285], [84, -285],
    ];
    for (const [x, y] of tufts) {
      this.line(x - 5, y, x - 9, y + 9, new Color(145, 179, 105), 2);
      this.line(x, y, x + 1, y + 12, new Color(173, 194, 118), 2);
      this.line(x + 4, y, x + 9, y + 8, new Color(119, 160, 91), 2);
      this.circle(x + 12, y - 2, 3, new Color(205, 184, 123));
    }

    // Enemy approach gate at the far end of the field (decorative, not a target).
    this.box(-92, 390, 184, 32, new Color(66, 72, 61), 7);
    this.box(-82, 395, 164, 24, new Color(116, 93, 67), 4);
    this.box(-64, 398, 12, 20, new Color(75, 65, 53), 2);
    this.box(52, 398, 12, 20, new Color(75, 65, 53), 2);
    this.line(-92, 420, -92, 448, new Color(74, 59, 48), 5);
    this.line(92, 420, 92, 448, new Color(74, 59, 48), 5);
    this.polygon([[-94, 448], [-35, 448], [-35, 418]], new Color(181, 92, 72));
    this.polygon([[94, 448], [35, 448], [35, 418]], new Color(181, 92, 72));

    // Decorative field stones.
    for (const [x, y] of [[-305, 205], [305, 205], [-300, -185], [300, -185], [-80, 95], [80, 95]]) {
      this.box(x - 5, y - 3, 11, 7, new Color(130, 139, 111), 3);
    }
  }

  private drawUnit(unit: CombatUnit, used: Set<string>, walking: boolean): void {
    const friendly = unit.side === 'player';
    const pose = this.getUnitVisualPose(unit, walking);
    const { x, y, facing, step, attackRecovery } = pose;
    const hasCharacterSprite = this.characterSprites.has(unit.id);
    const isTitan = unit.cardId === 'tempest-titan';
    const isShield = unit.cardId === 'shieldbearer';
    const isSpear = unit.cardId === 'spear-trio';
    const isRunner = unit.cardId === 'bridge-runner';
    const isBombardier = unit.cardId === 'bombardier';
    const isScout = unit.enemyKind === 'scout';
    const isBrute = unit.enemyKind === 'brute';
    const isElite = unit.enemyKind === 'elite';
    const isSiege = unit.enemyKind === 'siege';
    let armor = friendly ? new Color(57, 137, 183) : new Color(181, 75, 65);
    let trim = friendly ? new Color(163, 216, 224) : new Color(244, 171, 125);
    const dark = friendly ? new Color(36, 76, 99) : new Color(92, 48, 48);
    if (isBrute) {
      armor = new Color(137, 66, 57);
      trim = new Color(201, 133, 92);
    } else if (isElite) {
      armor = new Color(156, 73, 57);
      trim = new Color(225, 190, 112);
    } else if (isScout) {
      armor = new Color(195, 94, 78);
      trim = new Color(247, 178, 137);
    }

    // These local helpers mirror every body/equipment offset around the unit's facing direction.
    const faceBox = (offsetX: number, offsetY: number, width: number, height: number,
      color: any, radius = 0): void => {
      this.box(x + offsetX - width / 2, y + offsetY * facing - height / 2,
        width, height, color, radius);
    };
    const faceCircle = (offsetX: number, offsetY: number, radius: number, color: any): void => {
      this.circle(x + offsetX, y + offsetY * facing, radius, color);
    };
    const faceLine = (x1: number, y1: number, x2: number, y2: number, color: any, width = 2): void => {
      this.line(x + x1, y + y1 * facing, x + x2, y + y2 * facing, color, width);
    };
    const facePolygon = (points: number[][], color: any): void => {
      this.polygon(points.map(([px, py]) => [x + px, y + py * facing]), color);
    };

    // Keep the contact shadow under both art and vector units; sprites replace only the body silhouette.
    this.ellipse(x, y - 10, unit.isBuilding ? 22 : 17, 6, new Color(43, 65, 52));
    if (!hasCharacterSprite) {
      this.circle(x, y - 5, unit.isBuilding ? 19 : (isTitan ? 20 : 16), dark);
      this.circle(x, y - 4, unit.isBuilding ? 16 : (isTitan ? 17 : 13), armor);
    }

    if (!hasCharacterSprite && (unit.isBuilding || unit.role === 'building')) {
      faceBox(0, -1, 36, 28, dark, 7);
      faceBox(0, -1, 28, 23, armor, 5);
      faceBox(-5, 14, 10, 25, new Color(75, 71, 61), 4);
      faceBox(-3, 22, 6, 15, trim, 2);
      faceLine(-14, 4, 14, 4, new Color(225, 211, 177), 2);
    } else if (!hasCharacterSprite) {
      const bodyHalfWidth = isTitan || isBrute ? 16
        : isShield || isElite ? 14 : isScout ? 9 : 11;
      faceBox(-6 + step, -11.5, 7, 9, dark, 3);
      faceBox(5 - step, -11.5, 7, 9, dark, 3);
      faceBox(0, 3, bodyHalfWidth * 2, isTitan ? 27 : 22, armor, 7);
      faceBox(0, -0.5, bodyHalfWidth * 2 - 6, 5, trim, 2);
      faceCircle(0, isTitan ? 19 : 16, isTitan ? 12 : 9, new Color(224, 184, 137));
      faceBox(0, 21.5, 22, 7, dark, 4);
      faceBox(0, 21, 14, 4, trim, 2);
      faceBox(0, 27, 20, 4, dark, 2);

      if (unit.role === 'ranged' && isSiege) {
        // Enemy siege crews carry a crossbow frame rather than a hand bow.
        faceBox(0, -4, 36, 11, new Color(91, 67, 51), 4);
        faceBox(0, -1, 26, 5, new Color(186, 145, 91), 2);
        faceLine(-18, -14, 18, -14, new Color(221, 193, 151), 3);
        faceLine(0, -14, 0, 8, new Color(219, 211, 184), 2);
        faceLine(-14, 10, 14, 10, new Color(91, 67, 51), 3);
      } else if (unit.role === 'ranged') {
        const bowX = isRunner ? 19 : 13;
        const bowY = isRunner ? 25 : 20;
        faceLine(11, -7, bowX, 10, new Color(111, 76, 48), 3);
        faceLine(bowX, 10, 11, bowY, new Color(111, 76, 48), 3);
        faceLine(11, -7, 11, bowY, new Color(224, 208, 175), 1);
        faceLine(-12, 8, -18, 24, new Color(119, 83, 53), 3);
      } else if (isSpear) {
        faceLine(7, -8, 15, 32, new Color(128, 92, 59), 3);
        facePolygon([[15, 32], [10, 25], [18, 25]], new Color(213, 216, 205));
        faceLine(-10, -3, -21, 25, new Color(128, 92, 59), 3);
      } else {
        faceCircle(isShield ? -17 : -14, -2, isShield ? 10 : 7, new Color(190, 153, 91));
        faceCircle(isShield ? -17 : -14, -2, isShield ? 7 : 4, trim);
        faceLine(10, -2, 22, 15, new Color(211, 216, 206), 4);
        faceLine(7, 2, 15, -5, new Color(111, 76, 48), 3);
      }

      if (unit.role === 'support') {
        faceBox(0, 23, 8, 22, new Color(237, 232, 204), 2);
        faceBox(0, 23, 22, 8, new Color(237, 232, 204), 2);
        faceBox(0, 23, 4, 18, new Color(185, 75, 65), 1);
        faceBox(0, 23, 18, 4, new Color(185, 75, 65), 1);
      }
      if (isBombardier) {
        faceCircle(-15, 14, 7, new Color(111, 80, 55));
        faceCircle(-15, 14, 4, new Color(210, 166, 85));
      }
      if (isRunner) {
        facePolygon([[-19, 5], [-29, 11], [-19, 17]], new Color(226, 210, 151));
        facePolygon([[-18, -5], [-27, 0], [-18, 5]], new Color(226, 210, 151));
      }
      if (isTitan) {
        faceBox(0, 12, 36, 8, new Color(185, 151, 100), 3);
        faceCircle(0, 30, 5, new Color(221, 204, 150));
      }
      if (isBrute) {
        facePolygon([[-14, 19], [-22, 32], [-7, 27]], new Color(93, 61, 51));
        facePolygon([[14, 19], [22, 32], [7, 27]], new Color(93, 61, 51));
        faceBox(0, -13, 30, 6, new Color(91, 54, 50), 3);
      }
      if (isElite) {
        facePolygon([[-8, 25], [0, 39], [8, 25]], new Color(225, 190, 112));
        faceCircle(0, 16, 3, new Color(255, 224, 150));
      }
      if (isScout) {
        faceLine(9, -2, 24, 10, new Color(224, 208, 175), 3);
        faceLine(-10, 4, -18, 13, new Color(111, 76, 48), 2);
      }
    }

    if ((unit.slowRemainingSeconds ?? 0) > 0) {
      const pulse = 18 + Math.sin(this.visualClock * 12 + unit.id) * 2;
      const frost = new Color(141, 224, 246);
      this.ring(x, y, pulse, frost, 2);
      for (let shard = 0; shard < 4; shard++) {
        const angle = (Math.PI * 2 * shard) / 4 + this.visualClock * 0.35;
        const sx = x + Math.cos(angle) * (pulse + 3);
        const sy = y + Math.sin(angle) * (pulse + 3);
        this.line(sx - 3, sy - 3, sx + 3, sy + 3, frost, 2);
        this.line(sx - 3, sy + 3, sx + 3, sy - 3, frost, 2);
      }
    }

    // Team-facing health bars sit just ahead of each unit's head.
    if (attackRecovery > 0 && unit.role !== 'support') {
      const weaponX = x + facing * (unit.isBuilding ? 23 : 21);
      const weaponY = y + facing * 8;
      const flash = unit.side === 'player'
        ? new Color(190, 239, 255, Math.round(80 + attackRecovery * 170))
        : new Color(255, 190, 151, Math.round(80 + attackRecovery * 170));
      if (unit.role === 'ranged' || unit.isBuilding) {
        this.circle(weaponX, weaponY, 2 + attackRecovery * 5, flash);
        this.ring(weaponX, weaponY, 4 + attackRecovery * 5, flash, 1.5);
      } else {
        const reach = 7 + attackRecovery * 11;
        this.line(weaponX - facing * 4, weaponY - 7, weaponX + facing * reach, weaponY + 7, flash, 2 + attackRecovery * 2);
        this.line(weaponX - facing * 2, weaponY + 7, weaponX + facing * (reach - 2), weaponY - 5, flash, 1.5);
      }
    }
    this.drawHealthBar(x, y + facing * 32, isTitan ? 58 : 42, unit.hp / unit.maxHp);
    this.drawEnemyClassEmblem(unit, x, y);
    this.drawAttackAnticipation(unit, x, y, facing);
  }

  /** A short visual-only tell before the next melee/ranged strike; simulation timing is unchanged. */
  private drawAttackAnticipation(unit: CombatUnit, x: number, y: number, facing: number): void {
    if (unit.role === 'support' || unit.isDead) return;
    const progress = getAttackWindupProgress(unit.attackCooldown, unit.attackInterval);
    if (progress <= 0) return;
    const pointX = x + facing * (unit.isBuilding ? 22 : 20);
    const pointY = y + facing * 7;
    const color = unit.side === 'player'
      ? new Color(177, 235, 255, Math.round(100 + progress * 140))
      : new Color(255, 190, 142, Math.round(100 + progress * 140));
    const radius = 4 + progress * 5;
    this.ring(pointX, pointY, radius, color, 1.5 + progress);
    this.line(pointX - radius * 0.55, pointY, pointX + radius * 0.55, pointY, color, 1.5);
    if (progress > 0.72) {
      this.circle(pointX, pointY, 2 + progress, new Color(255, 245, 208));
    }
  }

  private drawEnemyClassEmblem(unit: CombatUnit, x: number, y: number): void {
    const mark = getEnemyVisualMark(unit.enemyKind);
    if (!mark || unit.side !== 'enemy') return;

    const palette: Record<typeof mark, { base: Color; accent: Color }> = {
      scout: { base: new Color(92, 125, 91), accent: new Color(219, 241, 174) },
      raider: { base: new Color(139, 91, 55), accent: new Color(255, 202, 128) },
      brute: { base: new Color(111, 58, 54), accent: new Color(238, 165, 131) },
      elite: { base: new Color(111, 82, 133), accent: new Color(246, 216, 143) },
      siege: { base: new Color(65, 91, 111), accent: new Color(190, 224, 240) },
    };
    const { base, accent } = palette[mark];
    const emblemY = y - 47;
    this.circle(x, emblemY, 9, new Color(25, 35, 37, 225));
    this.circle(x, emblemY, 7, base);

    // Each class uses a different geometric mark so it remains identifiable at small scale.
    if (mark === 'scout') {
      this.polygon([[x, emblemY + 5], [x + 4, emblemY], [x, emblemY - 5], [x - 4, emblemY]], accent);
    } else if (mark === 'raider') {
      this.line(x - 4, emblemY + 3, x, emblemY - 2, accent, 2);
      this.line(x, emblemY - 2, x + 4, emblemY + 3, accent, 2);
      this.line(x - 3, emblemY - 1, x, emblemY - 5, accent, 1.5);
      this.line(x, emblemY - 5, x + 3, emblemY - 1, accent, 1.5);
    } else if (mark === 'brute') {
      this.box(x - 4, emblemY - 4, 8, 8, accent, 1);
      this.box(x - 1, emblemY - 6, 2, 12, base, 1);
    } else if (mark === 'elite') {
      this.polygon([[x - 5, emblemY + 3], [x - 4, emblemY - 3], [x, emblemY], [x + 4, emblemY - 3], [x + 5, emblemY + 3]], accent);
      this.line(x - 4, emblemY - 4, x + 4, emblemY - 4, accent, 1.5);
    } else {
      this.line(x - 5, emblemY, x + 5, emblemY, accent, 2);
      this.line(x, emblemY - 5, x, emblemY + 5, accent, 2);
      this.circle(x, emblemY, 2, base);
    }
  }

  private drawTowerDamageEffects(): void {
    for (const effect of this.towerDamageEffects) {
      const point = this.towerPoint(effect.towerId);
      const progress = Math.max(0, Math.min(1, effect.elapsed / effect.duration));
      const alpha = Math.round(220 * (1 - progress));
      const flash = new Color(255, 116, 91, alpha);
      const radius = 19 + progress * 43;
      this.ring(point.x, point.y, radius, flash, Math.max(1, 4 - progress * 3));
      this.ring(point.x, point.y, radius * 0.52, new Color(255, 199, 157, Math.round(alpha * 0.8)), 2);
    }
  }

  private drawTower(tower: BattleTower, used: Set<string>): void {
    const x = tower.id === 'king' ? 0 : tower.id === 'princess-left' ? -158 : 158;
    const y = tower.id === 'king' ? -225 : -145;
    const w = tower.id === 'king' ? 116 : 94;
    const h = tower.id === 'king' ? 76 : 64;
    const alive = tower.alive;
    const stone = alive ? new Color(164, 153, 126) : new Color(83, 82, 75);
    const shadow = new Color(44, 57, 52);
    const roof = tower.id === 'king' ? new Color(89, 112, 119) : new Color(146, 81, 66);

    this.ellipse(x, y - 3, w * 0.53, 10, shadow);
    this.box(x - w / 2, y, w, h, shadow, 12);
    this.box(x - w / 2 + 4, y + 4, w - 8, h - 7, stone, 9);
    this.box(x - w / 2 + 9, y + 12, w - 18, 8, alive ? new Color(190, 180, 149) : new Color(99, 96, 86), 3);

    // Side buttresses and crenellated parapet.
    for (const side of [-1, 1]) {
      this.box(x + side * (w / 2 - 13) - 7, y + 6, 14, h - 2, alive ? new Color(133, 128, 111) : new Color(72, 72, 67), 4);
      this.box(x + side * (w / 2 - 13) - 9, y + h - 2, 18, 17, stone, 3);
    }
    this.box(x - w * 0.31, y + h - 1, w * 0.62, 16, stone, 3);
    for (let i = -2; i <= 2; i++) {
      this.box(x + i * 15 - 5, y + h + 7, 10, 13, stone, 2);
    }

    // Central roof and arrow slit.
    this.polygon([[x - 31, y + h + 14], [x + 31, y + h + 14], [x, y + h + (tower.id === 'king' ? 43 : 36)]], roof);
    this.box(x - 4, y + 18, 8, 22, new Color(66, 75, 75), 3);
    this.box(x - 2, y + 21, 4, 15, new Color(211, 196, 156), 1);
    if (tower.id === 'king') {
      this.box(x - 8, y + 3, 16, 30, new Color(101, 78, 59), 5);
      this.box(x - 5, y + 5, 10, 23, new Color(58, 54, 47), 4);
    }

    // Small banner identifies the defended keep without using copyrighted imagery.
    const flagX = x + 25;
    const flagY = y + h + 28;
    this.line(flagX, flagY - 7, flagX, flagY + 28, new Color(81, 69, 54), 3);
    const flag = tower.id === 'king' ? new Color(216, 178, 91) : new Color(74, 143, 176);
    this.polygon([[flagX + 1, flagY + 24], [flagX + 28, flagY + 18], [flagX + 1, flagY + 9]], flag);

    const status = getTowerHealthStatus(tower.hp, tower.maxHp, tower.alive);
    const hpRatio = Math.max(0, Math.min(1, tower.hp / Math.max(1, tower.maxHp)));
    const hpY = y + h + 46;
    this.drawHealthBar(x, hpY, w, hpRatio);
    const name = tower.id === 'king' ? '主城' : tower.id === 'princess-left' ? '左侧箭塔' : '右侧箭塔';
    const key = 'tower-' + tower.id;
    this.label(key, name, x, y + h / 2, tower.id === 'king' ? 17 : 15, new Color(255, 244, 220), 130, 34);
    used.add(key);

    const statusText = status === 'destroyed' ? '失守'
      : status === 'critical' ? '危急 ' + Math.ceil(hpRatio * 100) + '%'
      : status === 'warning' ? '警戒 ' + Math.ceil(hpRatio * 100) + '%'
      : Math.ceil(hpRatio * 100) + '%';
    const statusColor = status === 'critical' || status === 'destroyed'
      ? new Color(255, 143, 119)
      : status === 'warning' ? new Color(255, 218, 151) : new Color(209, 225, 205);
    const statusX = x + w / 2 + 34;
    this.label('tower-status-' + tower.id, statusText, statusX, hpY,
      12, statusColor, 78, 24);
    used.add('tower-status-' + tower.id);

    if (status === 'warning' || status === 'critical') {
      const pulse = Math.sin(this.visualClock * (status === 'critical' ? 9 : 5)) * 2;
      this.ring(x, y + h / 2, w * 0.66 + pulse,
        status === 'critical' ? new Color(255, 118, 93, 210) : new Color(255, 205, 121, 150),
        status === 'critical' ? 3 : 2);
      if (status === 'critical') {
        this.label('tower-warning-' + tower.id, tower.id === 'king' ? '主城危急' : '箭塔危急',
          x, y + h + 76, 13, new Color(255, 158, 132), 120, 25);
        used.add('tower-warning-' + tower.id);
      }
    }
  }

  private drawCardPanel(cardId: string, index: number, energy: number): void {
    const card = CARD_BY_ID.get(cardId);
    const x = -255 + index * 170;
    const selected = this.selectedCard === cardId && this.selectedCardSource === 'hand';
    const affordable = card !== undefined && energy + 1e-9 >= card.cost;
    const rarityColor = card?.rarity === 'mythic' ? new Color(201, 134, 75)
      : card?.rarity === 'epic' ? new Color(149, 116, 194)
      : card?.rarity === 'rare' ? new Color(91, 159, 204)
      : new Color(150, 174, 151);

    this.box(x - 78, -568, 156, 120, selected ? new Color(242, 207, 117) : new Color(18, 30, 34), 15);
    this.box(x - 73, -563, 146, 110, selected ? new Color(83, 111, 111)
      : affordable ? new Color(52, 76, 73) : new Color(36, 48, 49), 12);
    this.box(x - 69, -559, 138, 5, rarityColor, 2);
    this.circle(x + 1, -496, 25, new Color(28, 45, 46));
    this.circle(x + 1, -496, 20, card?.kind === 'spell' ? new Color(151, 101, 157)
      : card?.kind === 'building' ? new Color(151, 133, 91) : new Color(74, 131, 151));
    if (card?.kind === 'building') {
      this.box(x - 10, -508, 23, 23, new Color(205, 189, 147), 5);
      this.box(x - 6, -501, 15, 16, new Color(94, 100, 87), 3);
      this.line(x + 1, -493, x + 13, -480, new Color(219, 204, 169), 3);
    } else if (card?.kind === 'spell') {
      this.circle(x + 1, -496, 12, new Color(228, 192, 126));
      this.line(x - 7, -507, x + 7, -484, new Color(255, 235, 178), 3);
      this.line(x + 7, -507, x - 7, -484, new Color(255, 235, 178), 3);
    } else {
      this.circle(x + 1, -498, 10, new Color(224, 184, 137));
      this.box(x - 12, -510, 26, 11, rarityColor, 4);
      this.line(x + 11, -500, x + 19, -486, new Color(227, 218, 196), 3);
    }

    this.circle(x - 51, -535, 15, affordable ? new Color(49, 112, 160) : new Color(65, 75, 77));
    this.circle(x - 51, -535, 11, affordable ? new Color(99, 179, 217) : new Color(94, 102, 101));
    this.label('card-cost-' + index, String(card?.cost ?? '?'), x - 51, -535, 16,
      new Color(255, 255, 246), 34, 30);
    this.label('card-' + index, this.cardName(cardId), x + 12, -535, 14,
      affordable ? new Color(250, 244, 221) : new Color(164, 171, 163), 108, 32);
    if (selected) {
      this.polygon([[x - 10, -455], [x + 10, -455], [x, -443]], new Color(242, 207, 117));
    }
  }


  private showRewardFeedback(outcome: RewardedResult, rewardName: string): void {
    if (outcome.status === 'completed') {
      this.rewardFeedbackText = outcome.source === 'ad'
        ? rewardName + '已生效'
        : '今日免费补偿已生效：' + rewardName;
    } else if (outcome.status === 'skipped') {
      this.rewardFeedbackText = '已跳过视频，仍可继续游玩';
    } else if (outcome.status === 'busy') {
      this.rewardFeedbackText = '奖励请求正在处理中';
    } else {
      this.rewardFeedbackText = '视频暂不可用，不影响正常游玩';
    }
    this.rewardFeedbackRemaining = 3.2;
  }

  private async requestOverdrive(): Promise<void> {
    if (this.rewardRequestBusy || !this.battle.canRequestOverdrive) return;
    this.rewardRequestBusy = true;
    try {
      this.showRewardFeedback(await this.rewardedHooks.offerOverdrive(this.battle), '双倍能量');
    } catch {
      this.rewardFeedbackText = '奖励加载失败，战斗已恢复';
      this.rewardFeedbackRemaining = 3.2;
    } finally {
      this.rewardRequestBusy = false;
      this.render();
    }
  }

  private async requestEmergencyMythic(): Promise<void> {
    if (this.rewardRequestBusy || !this.battle.canRequestEmergencyMythicDrop) return;
    this.rewardRequestBusy = true;
    try {
      this.showRewardFeedback(await this.rewardedHooks.offerEmergencyMythic(this.battle), '紧急神话卡');
    } catch {
      this.rewardFeedbackText = '奖励加载失败，战斗已恢复';
      this.rewardFeedbackRemaining = 3.2;
    } finally {
      this.rewardRequestBusy = false;
      this.render();
    }
  }

  private async requestLastStandRevive(): Promise<void> {
    if (this.rewardRequestBusy || !this.lastStandPrompt) return;
    this.rewardRequestBusy = true;
    try {
      const outcome = await this.rewardedHooks.offerLastStand(this.battle);
      if (outcome.status !== 'busy') this.lastStandPrompt = false;
      this.showRewardFeedback(outcome, '主城复活');
    } catch {
      this.battle.resume();
      this.lastStandPrompt = false;
      this.rewardFeedbackText = '奖励加载失败，战斗已恢复';
      this.rewardFeedbackRemaining = 3.2;
    } finally {
      this.rewardRequestBusy = false;
      this.render();
    }
  }

  private claimBaseChest(): void {
    const chest = this.battle.claimResultChest();
    if (!chest) return;
    this.resultChestText = '已领取基础奖励：+' + chest.gold + ' 金币';
    this.rewardFeedbackText = this.resultChestText;
    this.rewardFeedbackRemaining = 4;
    this.render();
  }

  private async requestTripledChest(): Promise<void> {
    if (this.rewardRequestBusy || !this.battle.canClaimResultChest) return;
    this.rewardRequestBusy = true;
    try {
      const result = await this.rewardedHooks.claimPostMatchChest(this.battle);
      if (result.outcome.status === 'busy') {
        this.rewardFeedbackText = '奖励请求正在处理中';
        this.rewardFeedbackRemaining = 3.2;
      } else if (result.chest) {
        this.resultChestText = result.chest.multiplier === 3
          ? '已领取三倍奖励：+' + result.chest.gold + ' 金币'
          : '已领取基础奖励：+' + result.chest.gold + ' 金币';
        this.rewardFeedbackText = this.resultChestText;
        this.rewardFeedbackRemaining = 4;
      }
    } catch {
      this.rewardFeedbackText = '奖励加载失败，可领取基础奖励';
      this.rewardFeedbackRemaining = 3.2;
    } finally {
      this.rewardRequestBusy = false;
      this.render();
    }
  }

  private tutorialGuidance(elapsedSeconds: number, friendlyUnitCount: number): string {
    if (friendlyUnitCount === 0) {
      return '训练 1/3 · 选择一张卡牌，再点击左路或右路部署守军';
    }
    if (elapsedSeconds < 18) {
      return '训练 2/3 · 观察守军拦截敌军；两条路线分别保护对应箭塔';
    }
    if (elapsedSeconds < 31) {
      return '训练 2/3 · 能量会自动恢复，试着为下一波保留费用';
    }
    if (elapsedSeconds < 39) {
      return '训练 3/3 · 留意箭塔生命值，优先支援压力较大的一路';
    }
    return '训练即将完成 · 继续防守，随后选择你的守护阵营';
  }

  private cardSelectionHint(defaultHint: string, energy: number): string {
    if (!this.selectedCard) return defaultHint;
    const card = CARD_BY_ID.get(this.selectedCard);
    if (!card) return '所选卡牌已不可用，请重新选择';
    if (energy + 1e-9 < card.cost) {
      return '能量不足：' + this.cardName(card.id) + ' 需要 ' + card.cost
        + '，当前 ' + energy.toFixed(1);
    }
    return '已选：' + this.cardName(card.id) + ' · ' + card.cost
      + ' 能量 · 点击左路或右路部署';
  }

  private deploymentFailureMessage(reason: import('./game/BattleManager').CardDeploymentFailureReason): string {
    const card = this.selectedCard ? CARD_BY_ID.get(this.selectedCard) : undefined;
    switch (reason) {
      case 'inactive-battle': return '当前状态不能部署卡牌';
      case 'unknown-card': return '卡牌数据不可用，请重新选择';
      case 'insufficient-energy':
        return '能量不足：' + this.cardName(this.selectedCard ?? '') + ' 需要 '
          + (card?.cost ?? '?') + '，当前 ' + this.battle.energy.toFixed(1);
      case 'card-not-available': return '这张卡已不在手牌中，请重新选择';
      case 'no-spell-target': return '这条路线没有敌军，' + this.cardName(this.selectedCard ?? '') + ' 无法命中';
      case 'unsupported-card': return '这张卡暂时无法部署，请重新选择';
    }
    return '部署失败，请重新选择卡牌';
  }

  private drawDeploymentTargets(used: Set<string>): void {
    if (!this.selectedCard || (this.battle.phase !== 'tutorial' && this.battle.phase !== 'battle')) return;
    const card = CARD_BY_ID.get(this.selectedCard);
    if (!card) return;

    for (const lane of ['left', 'right'] as const) {
      const x = lane === 'left' ? -158 : 158;
      const failure = this.battle.getCardDeploymentFailure(
        this.selectedCard, lane, this.selectedCardSource,
      );
      const available = failure === null;
      const accent = available
        ? new Color(105, 218, 237, 205)
        : new Color(142, 154, 142, 105);

      // A low-opacity lane wash and bright rails make the tap target legible
      // without obscuring units, bridges, health bars or combat effects.
      this.box(x - 43, -258, 86, 552,
        available ? new Color(70, 175, 206, 34) : new Color(88, 101, 92, 18), 18);
      this.line(x - 44, -244, x - 44, 275, accent, available ? 3 : 1);
      this.line(x + 44, -244, x + 44, 275, accent, available ? 3 : 1);
      this.line(x - 44, -244, x - 24, -244, accent, 3);
      this.line(x + 24, -244, x + 44, -244, accent, 3);

      const laneName = lane === 'left' ? '左路' : '右路';
      const laneStatus = available ? laneName + ' · 点击部署'
        : failure === 'no-spell-target' ? laneName + ' · 暂无敌军'
        : failure === 'insufficient-energy' ? laneName + ' · 能量不足'
        : laneName + ' · 不可部署';
      this.box(x - 66, 100, 132, 38,
        available ? new Color(21, 65, 73, 232) : new Color(45, 54, 50, 222), 10);
      const labelKey = 'deployment-lane-' + lane;
      this.label(labelKey, laneStatus, x, 119, 13,
        available ? new Color(220, 250, 255) : new Color(188, 194, 181), 144, 30);
      used.add(labelKey);

      if (!available) continue;
      if (card.kind === 'spell') {
        const target = this.battle.enemyUnits
          .filter((enemy) => !enemy.isDead && enemy.lane === lane)
          .sort((a, b) => b.progress - a.progress)[0];
        if (target) {
          const point = this.progressPoint(lane, target.progress);
          const pulse = 2 + Math.sin(this.visualClock * 8) * 2;
          this.ring(point.x, point.y, 21 + pulse, accent, 3);
          this.circle(point.x, point.y, 4, new Color(225, 251, 255));
        }
      } else {
        const spawnY = card.kind === 'building' ? 410 - 0.83 * 570 : 410 - 0.88 * 570;
        const pulse = 2 + Math.sin(this.visualClock * 8) * 2;
        this.ring(x, spawnY, 18 + pulse, accent, 3);
        this.line(x - 28, spawnY, x - 18, spawnY, accent, 3);
        this.line(x + 18, spawnY, x + 28, spawnY, accent, 3);
      }
    }
  }

  private drawLaneThreatIndicators(enemies: readonly CombatUnit[], used: Set<string>): void {
    for (const lane of ['left', 'right'] as const) {
      const summary = getLaneThreatSummary(enemies, lane);
      const x = lane === 'left' ? -158 : 158;
      const laneName = lane === 'left' ? '左路' : '右路';
      const statusText = summary.status === 'critical' ? '危险'
        : summary.status === 'warning' ? '注意' : '安全';
      const countText = summary.enemyCount > 9 ? '9+' : String(summary.enemyCount);
      const panelColor = summary.status === 'critical' ? new Color(91, 43, 39, 238)
        : summary.status === 'warning' ? new Color(91, 72, 42, 238)
        : new Color(35, 68, 57, 230);
      const accent = summary.status === 'critical' ? new Color(255, 125, 103)
        : summary.status === 'warning' ? new Color(255, 205, 119)
        : new Color(143, 218, 165);
      const textColor = summary.status === 'critical' ? new Color(255, 224, 210)
        : summary.status === 'warning' ? new Color(255, 239, 205)
        : new Color(216, 244, 220);

      // Keep the route chips in the gap between the wave alert and phase header.
      this.box(x - 66, 474, 132, 36, panelColor, 9);
      this.circle(x - 49, 492, 4, accent);
      const key = 'lane-pressure-' + lane;
      this.label(key, laneName + ' · ' + statusText + ' · ' + countText,
        x + 8, 492, 12, textColor, 110, 26);
      used.add(key);
    }
  }

  private render(): void {
    if (!this.graphics || !this.battle) return;
    const g = this.graphics;
    const used = new Set<string>();
    g.clear();

    const snapshot = this.battle.getSnapshot();
    this.movingUnitIds.clear();
    const activeUnitIds = new Set<number>();
    for (const unit of [...snapshot.enemyUnits, ...snapshot.playerUnits]) {
      activeUnitIds.add(unit.id);
      const previousProgress = this.previousUnitProgress.get(unit.id);
      if (previousProgress !== undefined && Math.abs(unit.progress - previousProgress) > 0.000001) {
        this.movingUnitIds.add(unit.id);
      }
      this.previousUnitProgress.set(unit.id, unit.progress);
    }
    for (const unitId of this.previousUnitProgress.keys()) {
      if (!activeUnitIds.has(unitId)) this.previousUnitProgress.delete(unitId);
    }
    this.syncCharacterSprites([...snapshot.enemyUnits, ...snapshot.playerUnits]);
    this.box(-340, 520, 680, 112, new Color(16, 30, 37), 20);
    if (this.waveAlertRemaining > 0 && this.waveAlertText) {
      this.box(-205, 420, 410, 42, new Color(106, 58, 48), 13);
      this.label('wave-alert', this.waveAlertText, 0, 441, 19, new Color(255, 224, 191), 380, 32);
      used.add('wave-alert');
    }
    this.label('title', 'CLASH KINGDOM', 0, 574, 27, new Color(245, 215, 153), 330, 42); used.add('title');
    const phaseText = snapshot.phase === 'tutorial' ? '训练战 · 学习部署卡牌'
      : snapshot.phase === 'battle' ? (snapshot.stage === 'warmup' ? '防守战 · 预热阶段' : '防守战 · 隘口攻势')
      : snapshot.phase === 'paused' ? '战斗暂停'
      : snapshot.phase === 'result' ? '本场战斗结束'
      : '选择阵营，开始防守';
    this.label('phase', phaseText, 0, 535, 20); used.add('phase');

    this.label('timer', snapshot.phase === 'tutorial'
      ? Math.max(0, 45 - Math.floor(snapshot.elapsedSeconds)) + 's'
      : Math.max(0, Math.ceil(snapshot.durationSeconds - snapshot.elapsedSeconds)) + 's',
      270, 465, 26, new Color(255, 224, 158)); used.add('timer');
    if (snapshot.phase === 'tutorial' || snapshot.phase === 'battle' || snapshot.phase === 'paused') {
      this.drawLaneThreatIndicators(snapshot.enemyUnits, used);
    }
    this.label('energy', '能量 ' + Math.floor(snapshot.energy) + ' / ' + snapshot.energyCap,
      -245, -370, 20, new Color(157, 220, 255)); used.add('energy');
    this.box(-330, -398, 660, 10, new Color(31, 49, 54), 5);
    this.box(-330, -398, 660 * snapshot.energy / snapshot.energyCap, 10, new Color(85, 184, 225), 5);

    this.drawDeploymentTargets(used);
    for (const tower of snapshot.towers) this.drawTower(tower, used);
    this.drawTowerDamageEffects();
    for (const unit of snapshot.enemyUnits) this.drawUnit(unit, used, this.movingUnitIds.has(unit.id));
    for (const unit of snapshot.playerUnits) this.drawUnit(unit, used, this.movingUnitIds.has(unit.id));
    this.drawProjectileEffects();
    this.drawCombatEffects();
    this.drawDamageNumbers(used);

    // Hand cards are live hit targets in the bottom tray.
    this.box(-340, -575, 680, 170, new Color(17, 31, 39), 20);
    this.box(-330, -571, 660, 4, new Color(100, 132, 116), 2);
    snapshot.hand.forEach((cardId, index) => {
      this.drawCardPanel(cardId, index, snapshot.energy);
      used.add('card-' + index);
      used.add('card-cost-' + index);
    });
    if (snapshot.tacticalSlotCardId) {
      const reserveSelected = this.selectedCardSource === 'reserve'
        && this.selectedCard === snapshot.tacticalSlotCardId;
      this.box(84, -450, 246, 38,
        reserveSelected ? new Color(164, 126, 70) : new Color(39, 65, 69), 11);
      this.label('reserve', '备用卡 · ' + this.cardName(snapshot.tacticalSlotCardId),
        207, -430, 15, new Color(255, 226, 164), 220, 30); used.add('reserve');
    }

    if (snapshot.phase === 'tutorial' || snapshot.phase === 'battle') {
      const defaultHint = snapshot.phase === 'tutorial'
        ? this.tutorialGuidance(snapshot.elapsedSeconds, snapshot.playerUnits.length)
        : '选择卡牌部署，守住两条战线';
      const hasSelection = this.selectedCard !== null;
      const hintText = hasSelection
        ? this.cardSelectionHint(defaultHint, snapshot.energy)
        : defaultHint;
      this.label('hint', hintText,
        hasSelection ? 105 : 0, hasSelection ? -350 : 475,
        hasSelection ? 15 : 16, new Color(255, 242, 196), hasSelection ? 400 : 320, 36);
      used.add('hint');
    }
    if (snapshot.phase === 'battle') {
      const overdriveReady = this.battle.canRequestOverdrive;
      const mythicReady = this.battle.canRequestEmergencyMythicDrop;
      this.box(-322, 322, 194, 48, overdriveReady ? new Color(44, 102, 126) : new Color(50, 59, 59), 11);
      this.label('reward-overdrive', overdriveReady ? '视频 · 双倍能量' : '双倍能量 · 已用',
        -225, 346, 15, overdriveReady ? new Color(230, 248, 255) : new Color(155, 165, 160), 180, 28);
      used.add('reward-overdrive');
      this.box(-112, 322, 194, 48, mythicReady ? new Color(105, 74, 126) : new Color(50, 59, 59), 11);
      this.label('reward-mythic', mythicReady ? '视频 · 紧急神话卡' : '神话卡 · 已用',
        -15, 346, 15, mythicReady ? new Color(248, 231, 255) : new Color(155, 165, 160), 180, 28);
      used.add('reward-mythic');
      this.box(250, 395, 90, 52, new Color(72, 85, 91), 12);
      this.label('pause', '暂停', 295, 420, 18); used.add('pause');
    }
    if (this.rewardFeedbackRemaining > 0 && this.rewardFeedbackText) {
      this.box(-235, 275, 470, 38, new Color(23, 42, 47), 10);
      this.label('reward-feedback', this.rewardFeedbackText, 0, 294, 16, new Color(224, 237, 212), 440, 26);
      used.add('reward-feedback');
    }
    if (this.deploymentFeedbackRemaining > 0 && this.deploymentFeedbackText) {
      this.box(-245, -320, 490, 38, new Color(24, 45, 49), 10);
      this.label('deployment-feedback', this.deploymentFeedbackText,
        0, -301, 16, new Color(205, 239, 215), 460, 28);
      used.add('deployment-feedback');
    }

    if ((snapshot.phase === 'intermission' || snapshot.phase === 'idle') && !this.provincePicker
      && this.battle.provinceId !== 'unassigned') {
      this.box(-320, -95, 145, 72, new Color(48, 82, 87), 12);
      this.label('province-board-open', '本机贡献榜', -247, -58, 16, new Color(229, 242, 222), 140, 34);
      used.add('province-board-open');
      this.box(-155, -95, 310, 72, new Color(73, 125, 102), 14);
      this.label('start-run', '开始防守', 0, -58, 23, new Color(255, 239, 207)); used.add('start-run');
      this.box(175, -95, 145, 72, new Color(63, 96, 126), 12);
      this.label('challenge-share', '邀请好友', 247, -58, 17, new Color(231, 242, 255), 140, 34);
      used.add('challenge-share');
    }

    if (this.provinceBoardOpen && (snapshot.phase === 'intermission' || snapshot.phase === 'idle')) {
      const board = this.provinceBoard.getSnapshot(this.battle.provinceId);
      this.box(-360, -500, 720, 1000, new Color(6, 14, 18, 185), 22);
      this.box(-280, 30, 560, 360, new Color(20, 37, 43), 22);
      this.label('province-board-title', '阵营贡献榜 · 本机模拟', 0, 355, 25, new Color(245, 218, 165), 500, 40);
      used.add('province-board-title');
      board.entries.forEach((entry, index) => {
        const name = entry.isLocalPlayer ? '本设备' : '模拟对手 ' + (index + 1);
        const y = 290 - index * 45;
        this.label('province-board-row-' + index,
          (index + 1) + '　' + name + '　' + entry.points + ' 点', 0, y,
          17, entry.isLocalPlayer ? new Color(178, 231, 212) : new Color(221, 229, 213), 490, 32);
        used.add('province-board-row-' + index);
      });
      this.label('province-board-disclaimer', '仅保存在本设备 · 不与其他玩家共享', 0, 108,
        14, new Color(193, 205, 188), 490, 28);
      used.add('province-board-disclaimer');
      this.box(-65, 48, 130, 40, new Color(73, 125, 102), 10);
      this.label('province-board-close', '关闭', 0, 68, 17, new Color(250, 242, 218), 120, 28);
      used.add('province-board-close');
    }
    if (!this.provinceBoardOpen && this.challengeNoticeRemaining > 0 && this.challengeNoticeText) {
      this.box(-240, 200, 480, 42, new Color(27, 52, 59, 238), 10);
      this.label('challenge-notice', this.challengeNoticeText, 0, 221,
        15, new Color(219, 241, 231), 455, 30);
      used.add('challenge-notice');
    }

    if (snapshot.phase === 'paused' && !this.lastStandPrompt) {
      this.box(-250, -65, 500, 150, new Color(18, 31, 39), 22);
      this.label('pause-title', this.lifecyclePause.awaitingUserResume ? '后台暂停 · 点击继续' : '战斗已暂停',
        0, 45, 26, new Color(255, 220, 159)); used.add('pause-title');
      if (this.rewardRequestBusy) {
        this.label('pause-title', '正在处理视频奖励…', 0, 45, 24, new Color(255, 220, 159));
      } else {
        this.box(-120, -45, 240, 58, new Color(73, 125, 102), 12);
        this.label('pause-resume', '继续', 0, -16, 20); used.add('pause-resume');
      }
    }

    if (this.provincePicker) {
      this.box(-300, -110, 600, 330, new Color(18, 31, 39), 24);
      this.label('province-title', '选择你的守护阵营', 0, 165, 28, new Color(255, 220, 159)); used.add('province-title');
      ['华东', '华南', '华北'].forEach((name, i) => {
        const x = -190 + i * 190;
        this.box(x - 82, 5, 164, 92, new Color(66, 111, 105), 14);
        this.label('province-' + i, name, x, 50, 22); used.add('province-' + i);
      });
      this.label('province-note', '阵营仅用于本机生成不同的模拟敌军', 0, -55, 16); used.add('province-note');
    }

    if (this.lastStandPrompt) {
      this.box(-285, -80, 570, 210, new Color(32, 42, 46), 22);
      this.label('last-stand-title', '主城危急！', 0, 80, 28, new Color(255, 178, 140)); used.add('last-stand-title');
      this.label('last-stand-copy', '可继续战斗，或选择不复活', 0, 30, 19); used.add('last-stand-copy');
      this.box(-270, -45, 255, 62, this.rewardRequestBusy ? new Color(52, 60, 60) : new Color(65, 109, 139), 12);
      this.label('last-stand-ad', this.rewardRequestBusy ? '正在处理…' : '视频复活 · 恢复主城',
        -142, -14, 17, new Color(237, 246, 255), 238, 32); used.add('last-stand-ad');
      this.box(15, -45, 255, 62, new Color(74, 125, 104), 12);
      this.label('last-stand-button', '不看视频，继续', 142, -14, 18); used.add('last-stand-button');
    }

    if (snapshot.phase === 'result') {
      this.box(-290, -105, 580, 260, new Color(18, 31, 39), 24);
      this.label('result-title', snapshot.towers.some(t => t.id === 'king' && t.alive) ? '防守成功' : '防线失守',
        0, 105, 32, new Color(255, 218, 153)); used.add('result-title');
      this.label('result-detail', '存活防御塔：' + snapshot.towers.filter(t => t.alive).length + ' / 3',
        0, 55, 20); used.add('result-detail');
      if (this.battle.canClaimResultChest) {
        this.box(-275, -65, 260, 58, new Color(73, 125, 102), 12);
        this.label('result-claim-base', '领取基础奖励', -145, -34, 18); used.add('result-claim-base');
        this.box(15, -65, 260, 58, this.rewardRequestBusy ? new Color(54, 62, 62) : new Color(87, 111, 143), 12);
        this.label('result-claim-triple', this.rewardRequestBusy ? '处理中…' : '视频 · 三倍奖励',
          145, -34, 18); used.add('result-claim-triple');
      } else {
        this.label('result-claim', this.resultChestText || '奖励已领取', 0, -34, 19); used.add('result-claim');
      }
      this.box(-145, -155, 290, 54, new Color(62, 88, 101), 12);
      this.label('result-restart', '再来一局', 0, -128, 19); used.add('result-restart');
    }

    this.label('wallet', '金币 ' + this.battle.walletGold + '   碎片 ' + this.battle.walletCardShards,
      0, -625, 15, new Color(224, 208, 171)); used.add('wallet');
    this.hideUnusedLabels(used);
  }

  private handleTouch(event: any): void {
    const ui = event.getUILocation();
    const local = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(ui.x, ui.y, 0));
    const x = local.x;
    const y = local.y;
    const phase = this.battle.phase;

    if (phase === 'paused' && !this.lastStandPrompt) {
      if (!this.rewardRequestBusy && y >= -85 && y <= 25) {
        if (this.lifecyclePause.awaitingUserResume) this.lifecyclePause.resume(this.battle);
        else this.battle.resume();
      }
      return;
    }

    if (this.provincePicker) {
      const index = getProvincePickerSelection(x, y);
      if (index !== null) {
        const provinces = ['east-china', 'south-china', 'north-china'] as const;
        this.battle.selectProvince(provinces[index]);
        this.provincePicker = false;
        this.render();
      }
      return;
    }

    if (this.lastStandPrompt) {
      if (this.rewardRequestBusy) return;
      const action = getLastStandTouchAction(x, y);
      if (action === 'revive') {
        void this.requestLastStandRevive();
      } else if (action === 'continue') {
        // The ad is optional; this button is the honest no-ad continuation path.
        this.lastStandPrompt = false;
        this.battle.resume();
      }
      return;
    }

    // Resolve pause before selected-card deployment so the control cannot place a card.
    if (phase === 'battle' && isPauseControlHit(x, y)) {
      this.battle.pause();
      return;
    }

    if (phase === 'result') {
      if (this.rewardRequestBusy) return;
      const action = getResultTouchAction(x, y);
      if (action === 'claim-base' && this.battle.canClaimResultChest) {
        this.claimBaseChest();
      } else if (action === 'claim-triple' && this.battle.canClaimResultChest) {
        void this.requestTripledChest();
      } else if (action === 'restart') {
        if (this.battle.canClaimResultChest) this.battle.claimResultChest();
        this.resultChestText = '';
        this.startDefenseRunFromMenu();
      }
      return;
    }

    if (phase === 'idle' || phase === 'intermission') {
      if (this.provinceBoardOpen) {
        if (x >= -78 && x <= 78 && y >= 40 && y <= 96) this.provinceBoardOpen = false;
        return;
      }
      if (y >= -103 && y <= -7 && this.battle.tutorialCompleted
        && this.battle.provinceId !== 'unassigned') {
        if (x >= -328 && x <= -167) this.provinceBoardOpen = true;
        else if (x >= 167 && x <= 328) this.shareCurrentChallenge();
        else if (x >= -163 && x <= 163) this.startDefenseRunFromMenu();
        this.render();
      }
      return;
    }

    if (phase === 'battle' && y >= 310 && y <= 375) {
      if (x >= -322 && x <= -128) {
        if (this.battle.canRequestOverdrive) void this.requestOverdrive();
      } else if (x >= -112 && x <= 82) {
        if (this.battle.canRequestEmergencyMythicDrop) void this.requestEmergencyMythic();
      }
      return;
    }

    if (phase === 'battle' && this.battle.tacticalSlotCardId
      && x >= 84 && y >= -450 && y <= -410) {
      this.selectedCard = this.battle.tacticalSlotCardId;
      this.selectedCardSource = 'reserve';
      return;
    }

    if ((phase === 'battle' || phase === 'tutorial') && y < -450 && y > -590) {
      const index = Math.floor((x + 340) / 170);
      const cardId = this.battle.hand[index];
      if (cardId) {
        this.selectedCard = cardId;
        this.selectedCardSource = 'hand';
      }
      return;
    }


    if (this.selectedCard && (phase === 'battle' || phase === 'tutorial') && y > -300 && y < 430) {
      const lane: LaneId = x < 0 ? 'left' : 'right';
      const failure = this.battle.getCardDeploymentFailure(
        this.selectedCard, lane, this.selectedCardSource,
      );
      if (failure) {
        this.deploymentFeedbackText = this.deploymentFailureMessage(failure);
        this.deploymentFeedbackRemaining = 2.2;
        if (failure === 'unknown-card' || failure === 'card-not-available') {
          this.selectedCard = null;
          this.selectedCardSource = 'hand';
        }
        return;
      }
      if (this.battle.deployCard(this.selectedCard, lane, this.selectedCardSource)) {
        this.selectedCard = null;
        this.selectedCardSource = 'hand';
      } else {
        this.deploymentFeedbackText = '部署未完成，请重新选择路线';
        this.deploymentFeedbackRemaining = 2.2;
      }
    }
  }
}
