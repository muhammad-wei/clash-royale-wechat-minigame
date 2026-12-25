export type DuelLocale = 'en' | 'zh-CN';

const DUEL_COPY = {
  en: {
    homeSubtitle: 'A TWO-LANE KINGDOM DUEL',
    homeDescription: 'Defend both lanes. Break the opposing keep.',
    arenaRules: '2 lanes · 2 bridges · 2 towers + 1 keep per side',
    starterDeck: 'STARTER DECK · 8 CARDS',
    startBattle: 'START BATTLE',
    offlineNote: 'OFFLINE · SOLO VS TACTICAL AI',
    seatLabel: 'YOU · TWO-LANE DUEL',
    selectCardHint: 'Select a card, then deploy in your lower territory',
    invalidZone: 'Choose a lane inside your deployment zone',
    pausedTitle: 'BATTLE PAUSED',
    resume: 'RESUME',
    victory: 'VICTORY',
    defeat: 'DEFEAT',
    draw: 'DRAW',
    drawDetail: 'The keeps stand evenly matched',
    timeoutDetail: 'Time expired · structure health decides the result',
    keepFellDetail: 'A keep has fallen',
    playAgain: 'PLAY AGAIN',
    mainMenu: 'MAIN MENU',
    cardUnit: 'UNIT',
    cardBuilding: 'BUILDING',
    cardSpell: 'SPELL',
    battleEnded: 'The match has already ended',
    unknownCard: 'That card is unavailable',
    cardNotInHand: 'Select a card from your current hand',
    insufficientEnergy: 'Not enough energy',
    invalidDepth: 'That position is outside your territory',
    unsupportedCard: 'This card is not ready yet',
    noSpellTarget: 'No enemy target in that lane',
    runtimePaused: 'Resume the battle before deploying',
  },
  'zh-CN': {
    homeSubtitle: '双路王国对决',
    homeDescription: '守住两条路线，摧毁敌方城堡。',
    arenaRules: '双路线 · 双桥 · 双方各两座防御塔与一座城堡',
    starterDeck: '起始卡组 · 8 张卡牌',
    startBattle: '开始战斗',
    offlineNote: '离线游玩 · 单人对战战术 AI',
    seatLabel: '你 · 双路对战',
    selectCardHint: '选择一张卡牌，再部署到己方区域',
    invalidZone: '请选择己方部署区域内的一条路线',
    pausedTitle: '战斗已暂停',
    resume: '继续战斗',
    victory: '胜利',
    defeat: '失败',
    draw: '平局',
    drawDetail: '双方城堡均未被摧毁',
    timeoutDetail: '时间结束 · 根据建筑剩余生命值判定',
    keepFellDetail: '一方城堡已被摧毁',
    playAgain: '再来一局',
    mainMenu: '返回主菜单',
    cardUnit: '单位',
    cardBuilding: '建筑',
    cardSpell: '法术',
    battleEnded: '本场战斗已经结束',
    unknownCard: '无法使用这张卡牌',
    cardNotInHand: '请选择当前手牌中的卡牌',
    insufficientEnergy: '能量不足',
    invalidDepth: '不能部署在该位置',
    unsupportedCard: '该卡牌暂未实装',
    noSpellTarget: '该路线没有可攻击的敌方目标',
    runtimePaused: '请先恢复战斗再部署',
  },
} as const;

export type DuelTextKey = keyof typeof DUEL_COPY.en;

const DUEL_CARD_NAMES: Record<string, string> = {
  squire: '新兵',
  shieldbearer: '盾卫',
  ranger: '游侠',
  longbow: '长弓手',
  'spear-trio': '长矛小队',
  bombardier: '轰击手',
  'bridge-runner': '桥头先锋',
  'field-medic': '战地医师',
  ballista: '床弩',
  'frost-turret': '寒霜炮塔',
  'tempest-titan': '风暴巨人',
  'meteor-fall': '陨星术',
};

export function resolveDuelLocale(language?: string | null): DuelLocale {
  return language?.trim().toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function duelText(locale: DuelLocale, key: DuelTextKey): string {
  return DUEL_COPY[locale][key];
}

export function localizeDuelCardName(
  locale: DuelLocale,
  cardId: string,
  fallbackName: string,
): string {
  return locale === 'zh-CN' ? (DUEL_CARD_NAMES[cardId] ?? fallbackName) : fallbackName;
}

export function localizeDuelCardKind(
  locale: DuelLocale,
  kind: 'unit' | 'building' | 'spell',
): string {
  if (locale === 'en') return kind.toUpperCase();
  if (kind === 'unit') return duelText(locale, 'cardUnit');
  if (kind === 'building') return duelText(locale, 'cardBuilding');
  return duelText(locale, 'cardSpell');
}
