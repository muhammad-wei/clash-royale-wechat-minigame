import { _decorator, Component, Graphics, Color, Node, UITransform, Label, Vec3, sys } from 'cc';
import { BattleManager } from './game/BattleManager';
import { CARD_BY_ID } from './game/DeckAndCardData';
import type { LaneId, BattleEvent, CombatUnit, BattleTower } from './game/BattleTypes';

const { ccclass } = _decorator;

/**
 * Runtime-generated playable battlefield. Attach to the scene Canvas node.
 * The scene is deliberately asset-free: all shapes are original vector primitives,
 * so the first playable build does not depend on missing external prefabs.
 */
@ccclass('BattleSceneController')
export class BattleSceneController extends Component {
  private battle!: BattleManager;
  private graphics: any;
  private labels = new Map<string, any>();
  private selectedCard: string | null = null;
  private provincePicker = false;
  private lastStandPrompt = false;
  private resultChestText = '';
  private touchHandler = (event: any) => this.handleTouch(event);

  onLoad(): void {
    const storage = {
      getItem: (key: string) => sys.localStorage.getItem(key),
      setItem: (key: string, value: string) => sys.localStorage.setItem(key, value),
    };
    this.battle = new BattleManager({ storage });
    this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
    this.node.getComponent(UITransform)!.setContentSize(750, 1334);
    const art = new Node('BattlefieldVectorLayer');
    art.addComponent(UITransform).setContentSize(750, 1334);
    this.node.addChild(art);
    this.graphics = art.addComponent(Graphics);
    this.node.on(Node.EventType.TOUCH_END, this.touchHandler, this);

    this.battle.onEvent((event: BattleEvent) => {
      if (event.type === 'province-selection-required') this.provincePicker = true;
      if (event.type === 'last-stand-offer') this.lastStandPrompt = true;
      if (event.type === 'match-ended') {
        this.lastStandPrompt = false;
        this.selectedCard = null;
      }
    });

    if (!this.battle.tutorialCompleted) {
      this.battle.startTutorial();
    } else if (this.battle.provinceId === 'unassigned') {
      this.provincePicker = true;
    }
    this.render();
  }

  onDestroy(): void {
    this.node.off(Node.EventType.TOUCH_END, this.touchHandler, this);
  }

  update(dt: number): void {
    this.battle.update(dt);
    this.render();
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

  private drawHealthBar(x: number, y: number, width: number, ratio: number): void {
    this.box(x - width / 2, y, width, 8, new Color(35, 42, 45), 4);
    this.box(x - width / 2, y, width * Math.max(0, Math.min(1, ratio)), 8,
      ratio > 0.5 ? new Color(105, 210, 137) : new Color(237, 104, 83), 4);
  }

  private unitPosition(unit: CombatUnit): { x: number; y: number } {
    return { x: unit.lane === 'left' ? -158 : 158, y: 410 - unit.progress * 570 };
  }

  private drawUnit(unit: CombatUnit, used: Set<string>): void {
    const { x, y } = this.unitPosition(unit);
    const color = unit.side === 'player' ? new Color(82, 185, 231) : new Color(231, 112, 88);
    this.circle(x, y, unit.isBuilding ? 25 : 19, color);
    this.circle(x, y + 4, unit.isBuilding ? 10 : 8, new Color(244, 238, 215));
    this.drawHealthBar(x, y - 28, 48, unit.hp / unit.maxHp);
    const key = 'unit-' + unit.id;
    this.label(key, unit.cardId ? (CARD_BY_ID.get(unit.cardId)?.name ?? '兵') : '敌兵', x, y - 49, 14);
    used.add(key);
  }

  private drawTower(tower: BattleTower, used: Set<string>): void {
    const x = tower.id === 'king' ? 0 : tower.id === 'princess-left' ? -158 : 158;
    const y = tower.id === 'king' ? -225 : -145;
    const w = tower.id === 'king' ? 112 : 88;
    const h = tower.id === 'king' ? 72 : 62;
    this.box(x - w / 2, y, w, h, tower.alive ? new Color(180, 145, 93) : new Color(68, 65, 61), 12);
    this.box(x - 8, y + h - 20, 16, 24, new Color(224, 201, 153), 4);
    this.drawHealthBar(x, y - 14, w, tower.hp / tower.maxHp);
    const name = tower.id === 'king' ? '主城' : tower.id === 'princess-left' ? '左塔' : '右塔';
    const key = 'tower-' + tower.id;
    this.label(key, name, x, y + 12, 18);
    used.add(key);
  }

  private render(): void {
    if (!this.graphics || !this.battle) return;
    const g = this.graphics;
    const used = new Set<string>();
    g.clear();

    // Original clean tactical board palette.
    this.box(-375, -667, 750, 1334, new Color(22, 43, 48), 0);
    this.box(-345, -300, 690, 750, new Color(42, 88, 72), 24);
    this.box(-325, -280, 650, 710, new Color(58, 112, 87), 20);
    this.box(-8, -275, 16, 690, new Color(46, 91, 72), 0);
    this.box(-325, 28, 650, 8, new Color(75, 133, 99), 0);

    // Two bridges and lane markings.
    for (const x of [-158, 158]) {
      this.box(x - 58, 4, 116, 42, new Color(156, 121, 78), 8);
      for (let i = 0; i < 5; i++) this.box(x - 48 + i * 24, 8, 12, 34, new Color(190, 155, 105), 2);
      this.box(x - 3, -265, 6, 675, new Color(90, 146, 105), 2);
    }

    const snapshot = this.battle.getSnapshot();
    this.box(-340, 520, 680, 112, new Color(16, 30, 37), 20);
    this.label('title', 'REALM DEFENDERS', 0, 574, 30, new Color(245, 215, 153)); used.add('title');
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
    this.label('energy', '能量 ' + Math.floor(snapshot.energy) + ' / ' + snapshot.energyCap,
      -245, -370, 20, new Color(157, 220, 255)); used.add('energy');
    this.box(-330, -398, 660, 10, new Color(31, 49, 54), 5);
    this.box(-330, -398, 660 * snapshot.energy / snapshot.energyCap, 10, new Color(85, 184, 225), 5);

    for (const tower of snapshot.towers) this.drawTower(tower, used);
    for (const unit of snapshot.enemyUnits) this.drawUnit(unit, used);
    for (const unit of snapshot.playerUnits) this.drawUnit(unit, used);

    // Hand cards are live hit targets in the bottom tray.
    this.box(-340, -575, 680, 170, new Color(17, 31, 39), 20);
    snapshot.hand.forEach((cardId, index) => {
      const card = CARD_BY_ID.get(cardId);
      const x = -255 + index * 170;
      const selected = this.selectedCard === cardId;
      this.box(x - 75, -565, 150, 112,
        selected ? new Color(84, 128, 154) : new Color(54, 72, 78), 14);
      this.label('card-' + index, (card?.name ?? cardId) + '\n' + (card?.cost ?? '?') + ' 能量',
        x, -520, 17, new Color(248, 239, 215), 146, 78); used.add('card-' + index);
    });
    if (snapshot.tacticalSlotCardId) {
      this.label('reserve', '战术槽：' + (CARD_BY_ID.get(snapshot.tacticalSlotCardId)?.name ?? '待命'),
        0, -445, 16, new Color(255, 214, 131)); used.add('reserve');
    }

    if (snapshot.phase === 'tutorial') {
      this.label('hint', this.selectedCard ? '已选卡牌：点击左侧或右侧战线部署' : '点击下方卡牌，再点击一条战线部署',
        0, 475, 20, new Color(255, 242, 196)); used.add('hint');
    } else if (snapshot.phase === 'battle') {
      this.label('hint', this.selectedCard ? '选择部署路线：左路 / 右路' : '选择卡牌部署，守住两条战线',
        0, 475, 18, new Color(255, 242, 196)); used.add('hint');
      this.box(250, 395, 90, 52, new Color(72, 85, 91), 12);
      this.label('pause', '暂停', 295, 420, 18); used.add('pause');
    }

    if ((snapshot.phase === 'intermission' || snapshot.phase === 'idle') && !this.provincePicker
      && this.battle.provinceId !== 'unassigned') {
      this.box(-155, -95, 310, 72, new Color(73, 125, 102), 14);
      this.label('start-run', '开始防守', 0, -58, 23, new Color(255, 239, 207)); used.add('start-run');
    }

    if (snapshot.phase === 'paused' && !this.lastStandPrompt) {
      this.box(-250, -65, 500, 150, new Color(18, 31, 39), 22);
      this.label('pause-title', '战斗已暂停', 0, 45, 26, new Color(255, 220, 159)); used.add('pause-title');
      this.box(-120, -45, 240, 58, new Color(73, 125, 102), 12);
      this.label('pause-resume', '继续', 0, -16, 20); used.add('pause-resume');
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
      this.box(-120, -45, 240, 62, new Color(74, 125, 104), 12);
      this.label('last-stand-button', '不复活，继续', 0, -14, 20); used.add('last-stand-button');
    }

    if (snapshot.phase === 'result') {
      this.box(-290, -105, 580, 260, new Color(18, 31, 39), 24);
      this.label('result-title', snapshot.towers.some(t => t.id === 'king' && t.alive) ? '防守成功' : '防线失守',
        0, 105, 32, new Color(255, 218, 153)); used.add('result-title');
      this.label('result-detail', '存活防御塔：' + snapshot.towers.filter(t => t.alive).length + ' / 3',
        0, 55, 20); used.add('result-detail');
      this.box(-145, -65, 290, 58, new Color(73, 125, 102), 12);
      this.label('result-claim', this.resultChestText || '领取结算奖励', 0, -34, 20); used.add('result-claim');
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
      if (y >= -85 && y <= 25) this.battle.resume();
      return;
    }

    if (this.provincePicker) {
      if (y >= 0 && y <= 125) {
        const index = Math.max(0, Math.min(2, Math.floor((x + 285) / 190)));
        const provinces = ['east-china', 'south-china', 'north-china'];
        this.battle.selectProvince(provinces[index]);
        this.provincePicker = false;
        this.render();
      }
      return;
    }

    if (this.lastStandPrompt) {
      if (y >= -80 && y <= 45) {
        // The ad is optional; this button is the honest no-ad continuation path.
        this.lastStandPrompt = false;
        this.battle.resume();
      }
      return;
    }

    if (phase === 'result') {
      if (y >= -100 && y <= -5) {
        const chest = this.battle.claimResultChest();
        if (chest) this.resultChestText = '已领取 +' + chest.gold + ' 金币';
        this.selectedCard = null;
        this.render();
      } else if (y >= -190 && y < -105) {
        if (this.battle.canClaimResultChest) this.battle.claimResultChest();
        this.resultChestText = '';
        this.battle.startDefenseRun();
      }
      return;
    }

    if (phase === 'idle' || phase === 'intermission') {
      if (y >= -105 && y <= -15 && this.battle.tutorialCompleted
        && this.battle.provinceId !== 'unassigned') this.battle.startDefenseRun();
      return;
    }

    if ((phase === 'battle' || phase === 'tutorial') && y < -450 && y > -590) {
      const index = Math.floor((x + 340) / 170);
      const cardId = this.battle.hand[index];
      if (cardId) this.selectedCard = cardId;
      return;
    }

    if (phase === 'battle' && x > 220 && y > 365 && y < 455) {
      this.battle.pause();
      return;
    }

    if (this.selectedCard && (phase === 'battle' || phase === 'tutorial') && y > -300 && y < 430) {
      const lane: LaneId = x < 0 ? 'left' : 'right';
      if (this.battle.deployCard(this.selectedCard, lane, 'hand')) this.selectedCard = null;
    }
  }
}
