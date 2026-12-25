import {
  _decorator,
  Color,
  Component,
  Game,
  Graphics,
  Label,
  Node,
  UITransform,
  Vec3,
  game,
  sys,
} from 'cc';
import { CARD_BY_ID, STARTER_DECK_IDS } from './game/DeckAndCardData';
import { createDuelBattle } from './duel/DuelBattle';
import { DuelMatchRuntime } from './duel/DuelMatchRuntime';
import {
  duelText,
  localizeDuelCardKind,
  localizeDuelCardName,
  resolveDuelLocale,
} from './duel/DuelLocalization';
import {
  createDuelSceneLayout,
  createDuelSceneSnapshot,
  resolveDuelDeploymentTarget,
  type DuelSceneLayout,
  type DuelSceneSnapshot,
} from './duel/DuelScenePresenter';

const { ccclass } = _decorator;

const DESIGN_WIDTH = 750;
const DESIGN_HEIGHT = 1334;

function fillBox(
  graphics: Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  color: Color,
  radius = 0,
): void {
  graphics.fillColor = color;
  if (radius > 0) graphics.roundRect(x, y, width, height, radius);
  else graphics.rect(x, y, width, height);
  graphics.fill();
}

function fillCircle(graphics: Graphics, x: number, y: number, radius: number, color: Color): void {
  graphics.fillColor = color;
  graphics.circle(x, y, radius);
  graphics.fill();
}

function fillEllipse(
  graphics: Graphics,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  color: Color,
): void {
  graphics.fillColor = color;
  graphics.ellipse(x, y, radiusX, radiusY);
  graphics.fill();
}

function strokeLine(
  graphics: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: Color,
  width = 2,
): void {
  graphics.lineWidth = width;
  graphics.strokeColor = color;
  graphics.moveTo(x1, y1);
  graphics.lineTo(x2, y2);
  graphics.stroke();
}

function fillTriangle(
  graphics: Graphics,
  points: readonly [number, number][],
  color: Color,
): void {
  if (points.length < 3) return;
  graphics.fillColor = color;
  graphics.moveTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index++) {
    graphics.lineTo(points[index][0], points[index][1]);
  }
  graphics.close();
  graphics.fill();
}

/**
 * TapTap duel scene controller.
 *
 * This is deliberately separate from the legacy WeChat BattleSceneController:
 * no ads, wave spawner, province board, WeChat globals or old BattleManager.
 * Attach this component to a portrait Canvas in a Cocos Creator 3.8.8 project.
 */
@ccclass('DuelBattleSceneController')
export class DuelBattleSceneController extends Component {
  private runtime!: DuelMatchRuntime;
  private layout!: DuelSceneLayout;
  private backgroundGraphics!: Graphics;
  private worldGraphics!: Graphics;
  private uiGraphics!: Graphics;
  private readonly labels = new Map<string, Label>();
  private readonly usedLabelKeys = new Set<string>();
  private readonly locale = resolveDuelLocale(sys.language);
  private selectedCardId: string | null = null;
  private screen: 'home' | 'battle' = 'home';
  private feedbackText = '';
  private feedbackRemaining = 0;
  private lifecyclePaused = false;
  private destroyed = false;

  private readonly touchHandler = (event: any): void => this.handleTouch(event);
  private readonly appHideHandler = (): void => this.handleAppHide();
  private readonly appShowHandler = (): void => this.handleAppShow();

  onLoad(): void {
    const rootTransform = this.node.getComponent(UITransform)
      ?? this.node.addComponent(UITransform);
    rootTransform.setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);

    this.backgroundGraphics = this.createGraphicsLayer('DuelArenaBackground');
    this.worldGraphics = this.createGraphicsLayer('DuelWorldLayer');
    this.uiGraphics = this.createGraphicsLayer('DuelHudLayer');

    this.layout = createDuelSceneLayout({
      width: DESIGN_WIDTH,
      height: DESIGN_HEIGHT,
    });
    this.runtime = new DuelMatchRuntime(this.createBattle(), {
      playerSide: 'north',
      aiSide: 'south',
      maxCatchUpTicks: 5,
      maxFrameDeltaSeconds: 0.25,
      maxAccumulatorSeconds: 0.25,
      aiSchedulerOptions: {
        initialDelaySeconds: 0.65,
        decisionIntervalSeconds: 0.55,
        reserveEnergy: 0.8,
      },
    });

    this.drawStaticArena();
    this.node.on(Node.EventType.TOUCH_END, this.touchHandler, this);
    game.on(Game.EVENT_HIDE, this.appHideHandler, this);
    game.on(Game.EVENT_SHOW, this.appShowHandler, this);
    this.render();
  }

  onDestroy(): void {
    this.destroyed = true;
    this.node.off(Node.EventType.TOUCH_END, this.touchHandler, this);
    game.off(Game.EVENT_HIDE, this.appHideHandler, this);
    game.off(Game.EVENT_SHOW, this.appShowHandler, this);
    this.labels.clear();
    this.usedLabelKeys.clear();
  }

  update(deltaSeconds: number): void {
    if (!this.runtime || this.destroyed) return;
    if (this.screen === 'battle') this.runtime.advanceFrame(deltaSeconds);
    const visualDelta = this.screen !== 'battle' || this.runtime.isPaused || !Number.isFinite(deltaSeconds)
      ? 0
      : Math.max(0, Math.min(deltaSeconds, 0.1));
    this.feedbackRemaining = Math.max(0, this.feedbackRemaining - visualDelta);
    if (this.feedbackRemaining === 0) this.feedbackText = '';
    this.render();
  }

  private createBattle() {
    return createDuelBattle({
      seed: 'clash-kingdom-' + Date.now().toString(36),
      northDeck: STARTER_DECK_IDS,
      southDeck: STARTER_DECK_IDS,
    });
  }

  private createGraphicsLayer(name: string): Graphics {
    const layer = new Node(name);
    layer.addComponent(UITransform).setContentSize(DESIGN_WIDTH, DESIGN_HEIGHT);
    this.node.addChild(layer);
    return layer.addComponent(Graphics);
  }

  private drawStaticArena(): void {
    const g = this.backgroundGraphics;
    g.clear();
    const board = this.layout.board;
    const bridgeY = board.bottom + this.layout.bridgeProgress * board.height;

    fillBox(g, -DESIGN_WIDTH / 2, -DESIGN_HEIGHT / 2,
      DESIGN_WIDTH, DESIGN_HEIGHT, new Color(18, 34, 39));
    fillBox(g, board.left - 22, board.bottom - 20,
      board.width + 44, board.height + 40, new Color(25, 48, 42), 28);
    fillBox(g, board.left - 10, board.bottom - 10,
      board.width + 20, board.height + 20, new Color(89, 112, 76), 22);
    fillBox(g, board.left, board.bottom,
      board.width, board.height, new Color(112, 137, 87), 18);

    // Two independent causeways and a central river. The bridge positions are
    // shared with the simulation's two lane identifiers.
    for (const lane of ['left', 'right'] as const) {
      const x = this.layout.laneCenters[lane];
      fillBox(g, x - 47, board.bottom + 10, 94, board.height - 20,
        new Color(145, 132, 98), 14);
      fillBox(g, x - 36, board.bottom + 10, 72, board.height - 20,
        new Color(183, 165, 119), 10);
      strokeLine(g, x, board.bottom + 24, x, bridgeY - 39,
        new Color(213, 198, 156, 100), 1.5);
      strokeLine(g, x, bridgeY + 39, x, board.top - 24,
        new Color(213, 198, 156, 100), 1.5);
    }

    fillBox(g, board.left, bridgeY - 34, board.width, 68,
      new Color(48, 103, 117), 6);
    fillBox(g, board.left, bridgeY - 27, board.width, 54,
      new Color(60, 139, 151), 4);
    for (const lane of ['left', 'right'] as const) {
      const x = this.layout.laneCenters[lane];
      fillEllipse(g, x, bridgeY - 3, 62, 37, new Color(34, 57, 53));
      fillBox(g, x - 57, bridgeY - 31, 114, 62,
        new Color(100, 91, 69), 8);
      fillBox(g, x - 51, bridgeY - 26, 102, 52,
        new Color(193, 171, 128), 6);
      for (let plank = 0; plank < 5; plank++) {
        const plankX = x - 44 + plank * 22;
        fillBox(g, plankX, bridgeY - 22, 16, 44,
          new Color(166, 145, 108), 2);
        strokeLine(g, plankX + 3, bridgeY - 19, plankX + 3, bridgeY + 19,
          new Color(218, 199, 158), 1);
      }
      fillBox(g, x - 60, bridgeY - 34, 120, 6,
        new Color(71, 77, 66), 2);
      fillBox(g, x - 60, bridgeY + 28, 120, 6,
        new Color(71, 77, 66), 2);
    }

    // Sparse environmental marks preserve the movement silhouettes.
    for (let index = 0; index < 12; index++) {
      const x = board.left + 24 + ((index * 83) % Math.max(1, board.width - 48));
      const y = board.bottom + 28 + ((index * 137) % Math.max(1, board.height - 56));
      if (Math.abs(y - bridgeY) < 52) continue;
      fillEllipse(g, x, y, 5 + (index % 3), 3,
        new Color(69, 101, 65, 170));
    }
    strokeLine(g, board.left + 8, board.bottom + 4,
      board.right - 8, board.bottom + 4, new Color(221, 205, 159, 140), 2);
    strokeLine(g, board.left + 8, board.top - 4,
      board.right - 8, board.top - 4, new Color(221, 205, 159, 140), 2);
  }

  private render(): void {
    if (!this.runtime || !this.layout) return;
    this.worldGraphics.clear();
    this.uiGraphics.clear();
    this.usedLabelKeys.clear();
    if (this.screen === 'home') {
      this.drawHomeScreen();
      this.hideUnusedLabels();
      return;
    }
    const snapshot = createDuelSceneSnapshot(
      this.runtime.battle,
      this.layout,
      this.runtime.playerSide,
      this.selectedCardId,
    );
    this.drawDeploymentZones(snapshot);
    for (const structure of snapshot.structures) this.drawStructure(structure);
    for (const unit of snapshot.units) this.drawUnit(unit);
    for (const projectile of snapshot.projectiles) {
      const color = projectile.team === 'player'
        ? new Color(166, 232, 238)
        : new Color(255, 168, 121);
      fillCircle(this.worldGraphics, projectile.x, projectile.y, 5.5, color);
      fillCircle(this.worldGraphics, projectile.x, projectile.y, 2, new Color(255, 244, 213));
    }
    this.drawHud(snapshot);
    if (snapshot.phase === 'ended') this.drawResultOverlay(snapshot);
    else if (this.runtime.isPaused) this.drawPauseOverlay();
    this.hideUnusedLabels();
  }

  private hideUnusedLabels(): void {
    for (const [key, label] of this.labels) {
      label.node.active = this.usedLabelKeys.has(key);
    }
  }

  private drawHomeScreen(): void {
    const g = this.uiGraphics;
    fillBox(g, -DESIGN_WIDTH / 2, -DESIGN_HEIGHT / 2,
      DESIGN_WIDTH, DESIGN_HEIGHT, new Color(8, 17, 19, 145));
    fillBox(g, -310, -225, 620, 560, new Color(17, 34, 36, 246), 26);
    fillBox(g, -286, -201, 572, 512, new Color(37, 59, 52, 238), 20);
    this.setLabel('home-title', 'CLASH KINGDOM', 0, 232, 38,
      new Color(244, 224, 184), 520, 58);
    this.setLabel('home-subtitle', duelText(this.locale, 'homeSubtitle'), 0, 184, 16,
      new Color(183, 205, 178), 480, 30);
    this.setLabel('home-description',
      duelText(this.locale, 'homeDescription'),
      0, 119, 19, new Color(231, 223, 196), 520, 38);
    this.setLabel('home-arena-rules',
      duelText(this.locale, 'arenaRules'),
      0, 72, 14, new Color(188, 204, 180), 540, 28);
    this.setLabel('home-deck-heading', duelText(this.locale, 'starterDeck'),
      0, 8, 15, new Color(225, 199, 148), 450, 28);
    const deckLineOne = STARTER_DECK_IDS.slice(0, 4)
      .map((id) => {
        const name = CARD_BY_ID.get(id)?.name ?? id;
        return localizeDuelCardName(this.locale, id, name);
      }).join('  ·  ');
    const deckLineTwo = STARTER_DECK_IDS.slice(4)
      .map((id) => {
        const name = CARD_BY_ID.get(id)?.name ?? id;
        return localizeDuelCardName(this.locale, id, name);
      }).join('  ·  ');
    this.setLabel('home-deck-line-one', deckLineOne, 0, -30, 14,
      new Color(223, 229, 202), 540, 27);
    this.setLabel('home-deck-line-two', deckLineTwo, 0, -62, 14,
      new Color(223, 229, 202), 540, 27);
    fillBox(g, -154, -171, 308, 78, new Color(72, 139, 119), 16);
    this.setLabel('home-start', duelText(this.locale, 'startBattle'), 0, -132, 23,
      new Color(250, 242, 215), 280, 42);
    this.setLabel('home-offline-note', duelText(this.locale, 'offlineNote'),
      0, -254, 12, new Color(169, 193, 176), 480, 24);
  }

  private drawDeploymentZones(snapshot: DuelSceneSnapshot): void {
    const g = this.worldGraphics;
    for (const zone of snapshot.deploymentZones) {
      fillBox(g, zone.left + 4, zone.bottom, zone.right - zone.left - 8,
        zone.top - zone.bottom, new Color(58, 153, 135, 48), 10);
    }
  }

  private drawStructure(structure: DuelSceneSnapshot['structures'][number]): void {
    const g = this.worldGraphics;
    const isKeep = structure.kind === 'keep';
    const width = isKeep ? 112 : 92;
    const height = isKeep ? 82 : 68;
    const stone = structure.alive ? new Color(179, 168, 139) : new Color(92, 91, 81);
    const edge = new Color(54, 61, 55);
    const roof = structure.team === 'player'
      ? new Color(48, 106, 119)
      : new Color(142, 70, 57);

    fillEllipse(g, structure.x, structure.y - height * 0.42,
      width * 0.58, 11, new Color(41, 58, 47, 190));
    fillBox(g, structure.x - width / 2, structure.y - height / 2,
      width, height, edge, 10);
    fillBox(g, structure.x - width / 2 + 5, structure.y - height / 2 + 5,
      width - 10, height - 10, stone, 8);
    fillBox(g, structure.x - width * 0.3, structure.y - 5,
      width * 0.6, 15, new Color(141, 132, 108), 3);
    fillTriangle(g, [
      [structure.x - width * 0.38, structure.y + height * 0.27],
      [structure.x + width * 0.38, structure.y + height * 0.27],
      [structure.x, structure.y + height * 0.27 + (isKeep ? 31 : 25)],
    ], roof);
    fillBox(g, structure.x - 5, structure.y - 17, 10, 27,
      new Color(71, 72, 64), 3);
    if (isKeep) {
      fillBox(g, structure.x - 9, structure.y - 30, 18, 30,
        new Color(101, 78, 57), 4);
      fillCircle(g, structure.x, structure.y + 8, 4,
        new Color(229, 207, 157));
    }
    const facing = structure.side === this.runtime.playerSide ? 1 : -1;
    this.drawHealthBar(structure.x, structure.y + facing * height * 0.58,
      isKeep ? 88 : 70, structure.hpRatio);
  }

  private drawUnit(unit: DuelSceneSnapshot['units'][number]): void {
    const g = this.worldGraphics;
    const friendly = unit.team === 'player';
    const armor = friendly ? new Color(47, 123, 143) : new Color(159, 76, 61);
    const trim = friendly ? new Color(165, 218, 219) : new Color(231, 163, 125);
    const shadow = new Color(39, 55, 47, 190);
    const radius = unit.isBuilding ? 18 : 15;
    const facing = unit.side === this.runtime.playerSide ? 1 : -1;

    fillEllipse(g, unit.x, unit.y - 10, radius + 4, 6, shadow);
    if (unit.isBuilding) {
      fillBox(g, unit.x - 19, unit.y - 15, 38, 31, shadow, 6);
      fillBox(g, unit.x - 15, unit.y - 11, 30, 23, armor, 5);
      strokeLine(g, unit.x - 13, unit.y + 2, unit.x + 13, unit.y + 2, trim, 3);
    } else {
      // Both seats use the same silhouette, mirrored toward the opposing keep.
      fillBox(g, unit.x - 10, unit.y - 12, 20, 24, armor, 7);
      fillBox(g, unit.x - 8, unit.y - 1, 16, 5, trim, 2);
      fillCircle(g, unit.x, unit.y + facing * 17, 8, new Color(221, 183, 145));
      fillBox(g, unit.x - 12, unit.y + facing * 20, 24, 6,
        new Color(58, 60, 54), 3);
      if (unit.role === 'ranged' || unit.role === 'support') {
        strokeLine(g, unit.x + 10, unit.y - facing * 5,
          unit.x + 20, unit.y + facing * 15, new Color(108, 78, 53), 3);
        strokeLine(g, unit.x + 20, unit.y + facing * 15,
          unit.x + 10, unit.y - facing * 5, trim, 1.5);
      } else {
        strokeLine(g, unit.x + 9, unit.y - facing * 6,
          unit.x + 19, unit.y + facing * 12, new Color(211, 214, 201), 3);
      }
    }
    fillCircle(g, unit.x - 13, unit.y - facing, 4, trim);
    this.drawHealthBar(
      unit.x, unit.y + facing * 34, unit.isBuilding ? 42 : 38, unit.hpRatio,
    );
  }

  private drawHealthBar(x: number, y: number, width: number, ratio: number): void {
    const safeRatio = Math.max(0, Math.min(1, ratio));
    fillBox(this.worldGraphics, x - width / 2, y, width, 7,
      new Color(34, 42, 39), 3);
    fillBox(this.worldGraphics, x - width / 2, y,
      Math.max(0, width * safeRatio), 7,
      safeRatio > 0.5 ? new Color(103, 194, 119) : new Color(222, 105, 78), 3);
  }

  private drawHud(snapshot: DuelSceneSnapshot): void {
    const g = this.uiGraphics;
    fillBox(g, -194, 585, 388, 70, new Color(23, 43, 44, 230), 18);
    fillBox(g, 252, 575, 94, 58, new Color(35, 55, 56, 235), 13);
    fillBox(g, -207, -649, 414, 28, new Color(25, 45, 45, 235), 10);
    fillBox(g, -196, -643, 392, 16, new Color(54, 75, 69), 7);
    fillBox(g, -196, -643, 392 * snapshot.playerEnergyRatio, 16,
      new Color(87, 181, 178), 7);

    this.setLabel('game-title', 'CLASH KINGDOM', 0, 624, 25,
      new Color(240, 226, 193), 340, 36);
    this.setLabel('match-time', this.formatTime(snapshot.remainingSeconds),
      0, 585, 24, new Color(251, 239, 209), 160, 34);
    this.setLabel('seat-label', duelText(this.locale, 'seatLabel'), 0, 555, 13,
      new Color(178, 198, 180), 300, 25);
    this.setLabel('pause-button', this.runtime.isPaused ? '▶' : 'Ⅱ',
      299, 605, 25, new Color(241, 226, 190), 62, 42);
    this.setLabel('energy-label',
      Math.floor(snapshot.playerEnergy * 10) / 10 + ' / ' + snapshot.playerMaxEnergy,
      0, -615, 16, new Color(232, 241, 218), 150, 24);

    const cardWidth = 145;
    const gap = 10;
    const total = cardWidth * 4 + gap * 3;
    const firstCenter = -total / 2 + cardWidth / 2;
    snapshot.hand.forEach((card, index) => {
      const x = firstCenter + index * (cardWidth + gap);
      const selected = card.selected;
      const surface = selected
        ? new Color(103, 111, 76)
        : new Color(37, 58, 57, 245);
      fillBox(g, x - cardWidth / 2, -580, cardWidth, 112,
        selected ? new Color(223, 194, 125) : new Color(15, 31, 32), 12);
      fillBox(g, x - cardWidth / 2 + 3, -577, cardWidth - 6, 106,
        surface, 10);
      fillCircle(g, x - 53, -493, 15, new Color(73, 145, 153));
      this.setLabel('card-cost-' + index, String(card.cost),
        x - 53, -493, 17, new Color(250, 244, 218), 30, 26);
      this.setLabel('card-name-' + index,
        localizeDuelCardName(this.locale, card.cardId, card.name),
        x + 8, -506, 13, card.canAfford
          ? new Color(242, 232, 207)
          : new Color(151, 158, 143), 104, 40);
      this.setLabel('card-kind-' + index, localizeDuelCardKind(this.locale, card.kind),
        x, -549, 10, new Color(166, 187, 165), 120, 20);
    });

    this.setLabel('deployment-hint',
      this.feedbackText || duelText(this.locale, 'selectCardHint'),
      0, -430, 13, this.feedbackText
        ? new Color(255, 205, 153)
        : new Color(205, 218, 194), 600, 25);
  }

  private drawPauseOverlay(): void {
    const g = this.uiGraphics;
    fillBox(g, -245, -105, 490, 210, new Color(15, 28, 31, 238), 22);
    this.setLabel('overlay-title', duelText(this.locale, 'pausedTitle'), 0, 44, 28,
      new Color(242, 220, 177), 380, 48);
    fillBox(g, -120, -47, 240, 62, new Color(67, 130, 116), 12);
    this.setLabel('overlay-action', duelText(this.locale, 'resume'), 0, -16, 20,
      new Color(247, 242, 219), 200, 38);
  }

  private drawResultOverlay(snapshot: DuelSceneSnapshot): void {
    const g = this.uiGraphics;
    fillBox(g, -260, -125, 520, 250, new Color(15, 28, 31, 242), 22);
    const title = snapshot.winner === 'draw'
      ? duelText(this.locale, 'draw')
      : snapshot.winner === this.runtime.playerSide
        ? duelText(this.locale, 'victory')
        : duelText(this.locale, 'defeat');
    this.setLabel('overlay-title', title, 0, 66, 34,
      new Color(245, 220, 171), 430, 55);
    const detail = snapshot.winner === 'draw'
      ? duelText(this.locale, 'drawDetail')
      : snapshot.remainingSeconds === 0
        ? duelText(this.locale, 'timeoutDetail')
        : duelText(this.locale, 'keepFellDetail');
    this.setLabel('overlay-detail', detail,
      0, 18, 16, new Color(196, 211, 192), 430, 32);
    fillBox(g, -246, -84, 228, 58, new Color(67, 130, 116), 12);
    this.setLabel('overlay-action', duelText(this.locale, 'playAgain'), -132, -55, 17,
      new Color(247, 242, 219), 204, 36);
    fillBox(g, 18, -84, 228, 58, new Color(70, 86, 83), 12);
    this.setLabel('overlay-home', duelText(this.locale, 'mainMenu'), 132, -55, 17,
      new Color(238, 231, 211), 204, 36);
  }

  private setLabel(
    key: string,
    value: string,
    x: number,
    y: number,
    fontSize: number,
    color: Color,
    width: number,
    height: number,
  ): void {
    this.usedLabelKeys.add(key);
    let label = this.labels.get(key);
    if (!label) {
      const node = new Node('DuelText_' + key);
      node.addComponent(UITransform).setContentSize(width, height);
      label = node.addComponent(Label);
      this.node.addChild(node);
      this.labels.set(key, label);
    }
    label.string = value;
    label.fontSize = fontSize;
    label.lineHeight = fontSize + 5;
    label.color = color;
    label.node.setPosition(new Vec3(x, y, 20));
    label.node.active = true;
  }

  private formatTime(seconds: number): string {
    const safe = Math.max(0, Math.floor(seconds));
    return Math.floor(safe / 60) + ':' + String(safe % 60).padStart(2, '0');
  }

  private handleTouch(event: any): void {
    if (!this.runtime || !this.layout) return;
    const ui = event.getUILocation();
    const point = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(
      new Vec3(ui.x, ui.y, 0),
    );
    const x = point.x;
    const y = point.y;
    const battle = this.runtime.battle;

    if (this.screen === 'home') {
      if (x >= -170 && x <= 170 && y >= -185 && y <= -90) {
        this.runtime.reset(this.createBattle());
        this.selectedCardId = null;
        this.feedbackText = '';
        this.screen = 'battle';
        this.render();
      }
      return;
    }

    if (battle.phase === 'ended') {
      if (x >= -250 && x <= -10 && y >= -100 && y <= -25) {
        this.runtime.reset(this.createBattle());
        this.selectedCardId = null;
        this.feedbackText = '';
        this.render();
      } else if (x >= 10 && x <= 250 && y >= -100 && y <= -25) {
        this.screen = 'home';
        this.selectedCardId = null;
        this.render();
      }
      return;
    }

    if (this.runtime.isPaused) {
      if (x >= -145 && x <= 145 && y >= -80 && y <= 20) {
        this.runtime.setPaused(false);
        this.lifecyclePaused = false;
        this.render();
      }
      return;
    }

    if (x >= 250 && x <= 350 && y >= 565 && y <= 645) {
      this.runtime.setPaused(true);
      this.render();
      return;
    }

    if (y >= -585 && y <= -455) {
      const cardWidth = 145;
      const gap = 10;
      const total = cardWidth * 4 + gap * 3;
      const firstCenter = -total / 2 + cardWidth / 2;
      const index = Math.round((x - firstCenter) / (cardWidth + gap));
      const center = firstCenter + index * (cardWidth + gap);
      if (index >= 0 && index < battle.participants[this.runtime.playerSide].hand.length
        && Math.abs(x - center) <= cardWidth / 2) {
        this.selectedCardId = battle.participants[this.runtime.playerSide].hand[index];
        this.feedbackText = '';
        this.feedbackRemaining = 0;
        this.render();
        return;
      }
    }

    if (!this.selectedCardId) return;
    const target = resolveDuelDeploymentTarget(
      this.layout,
      this.runtime.playerSide,
      x,
      y,
    );
    if (!target) {
      this.feedbackText = duelText(this.locale, 'invalidZone');
      this.feedbackRemaining = 1.6;
      this.render();
      return;
    }

    const result = this.runtime.deployPlayerCard(
      this.selectedCardId,
      target.lane,
      target.deploymentDepth,
    );
    if (result.ok) {
      this.selectedCardId = null;
      this.feedbackText = '';
    } else {
      this.feedbackText = this.deploymentFailureText(result.reason);
      this.feedbackRemaining = 1.8;
    }
    this.render();
  }

  private deploymentFailureText(reason: string): string {
    const messages: Record<string, string> = {
      'battle-ended': duelText(this.locale, 'battleEnded'),
      'unknown-card': duelText(this.locale, 'unknownCard'),
      'card-not-in-hand': duelText(this.locale, 'cardNotInHand'),
      'insufficient-energy': duelText(this.locale, 'insufficientEnergy'),
      'invalid-deployment-depth': duelText(this.locale, 'invalidDepth'),
      'unsupported-card': duelText(this.locale, 'unsupportedCard'),
      'no-spell-target': duelText(this.locale, 'noSpellTarget'),
      'runtime-paused': duelText(this.locale, 'runtimePaused'),
    };
    return messages[reason] ?? duelText(this.locale, 'unsupportedCard');
  }

  private handleAppHide(): void {
    if (!this.runtime || this.runtime.battle.phase !== 'playing') return;
    this.runtime.setPaused(true);
    this.lifecyclePaused = true;
    this.selectedCardId = null;
    this.render();
  }

  private handleAppShow(): void {
    // Deliberately remain paused after returning to foreground. The player
    // must explicitly press Resume; lifecycle time is never simulated.
    if (this.lifecyclePaused) this.render();
  }
}
