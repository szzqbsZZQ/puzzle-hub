/* ============================================================
 * 脑力大世界 · 展翅翱翔（Wingspan）完整规则引擎
 * ------------------------------------------------------------
 * 依据 Elizabeth Hargrave 原版基础游戏 / BGA 规则：
 *  - 4 回合，每回合 8 / 7 / 6 / 5 次行动（共 26 次）
 *  - 三栖息地各 5 格：森林(取食 1/1/2/2/3)、草原(下蛋 2/2/3/3/4)、湿地(抽牌 1/1/2/2/3)
 *  - 打鸟列蛋成本 0/1/1/2/2，另付卡面食物；任意 2 食物可抵 1 指定食物
 *  - 喂食器 5 骰，空则重掷；5 种食物；每轮一个回合目标，开局奖励卡二选一
 *  - 鸟类能力：打出时(white)、启动时(brown, 从右至左)、回合结束、终局
 *  - 终局计分：鸟分 + 蛋 +  caches + tucked + 奖励卡 + 回合目标；同分比剩余食物
 *
 * 暴露：window.Wingspan.createGame({ playerName, onEnd, net }).start(mount)
 * ============================================================ */
(function (global) {
  'use strict';

  const HABS = [
    { key: 'forest', name: '森林', icon: '🌲', act: '获取食物', actIcon: '🌾', slots: [1, 1, 2, 2, 3] },
    { key: 'grassland', name: '草原', icon: '🌿', act: '下蛋', actIcon: '🥚', slots: [2, 2, 3, 3, 4] },
    { key: 'wetland', name: '湿地', icon: '💧', act: '抽鸟牌', actIcon: '🃏', slots: [1, 1, 2, 2, 3] },
  ];
  const EGG_COST = [0, 1, 1, 2, 2];
  const FOODS = [
    { key: 'seed', name: '种子', icon: '🌾', color: '#eab308' },
    { key: 'invertebrate', name: '虫', icon: '🐛', color: '#a3e635' },
    { key: 'fruit', name: '果实', icon: '🍎', color: '#ef4444' },
    { key: 'rodent', name: '鼠', icon: '🐭', color: '#94a3b8' },
    { key: 'fish', name: '鱼', icon: '🐟', color: '#38bdf8' },
  ];
  const FOOD_MAP = {}; FOODS.forEach(f => { FOOD_MAP[f.key] = f; });
  const NESTS = { bowl: '碗巢', cavity: '洞巢', ground: '地巢', platform: '台巢', star: '任意巢' };
  const ROUND_ACTIONS = [8, 7, 6, 5];

  /* ---------- 鸟类图鉴（48 种，含真实北美鸟名、食物成本、分数、蛋上限、巢型、能力）----------
   * hab: 栖息地索引 0森林 1草原 2湿地
   * cost: 食物需求数组，如 ['seed','invertebrate']；'any' 表示任意食物
   * pts: 分数; limit: 蛋上限; nest: 巢型; wing: 翼展(cm); mass: 体重(g)
   * play: 打出时能力; brown: 启动时能力（执行对应栖息地行动时触发）
   * end: 终局能力
   */
  const BIRDS = [
    // —— 森林 16 ——
    { id: 'b01', name: '北美红雀', cn: '北美红雀', hab: 0, cost: ['seed'], pts: 2, limit: 2, nest: 'bowl', wing: 30, mass: 45 },
    { id: 'b02', name: '黑顶山雀', cn: '黑顶山雀', hab: 0, cost: ['invertebrate'], pts: 1, limit: 3, nest: 'cavity', wing: 20, mass: 12, brown: 'egg1' },
    { id: 'b03', name: '啄木鸟', cn: '绒啄木鸟', hab: 0, cost: ['invertebrate', 'invertebrate'], pts: 3, limit: 2, nest: 'cavity', wing: 35, mass: 55, play: 'tuck1' },
    { id: 'b04', name: '松鸦', cn: '暗冠蓝鸦', hab: 0, cost: ['seed', 'fruit'], pts: 3, limit: 2, nest: 'platform', wing: 40, mass: 100, brown: 'cache1' },
    { id: 'b05', name: '猫头鹰', cn: '东美角鸮', hab: 0, cost: ['rodent'], pts: 4, limit: 2, nest: 'cavity', wing: 60, mass: 150, play: 'draw1' },
    { id: 'b06', name: '知更鸟', cn: '美洲知更鸟', hab: 0, cost: ['invertebrate', 'fruit'], pts: 3, limit: 3, nest: 'bowl', wing: 36, mass: 77, brown: 'egg1' },
    { id: 'b07', name: '山鹬', cn: '美洲山鹬', hab: 0, cost: ['invertebrate', 'invertebrate'], pts: 4, limit: 3, nest: 'ground', wing: 45, mass: 120, brown: 'food1' },
    { id: 'b08', name: '红背䶄鸮', cn: '红背䶄鸮', hab: 0, cost: ['rodent', 'rodent'], pts: 5, limit: 2, nest: 'cavity', wing: 105, mass: 500, play: 'pts3' },
    { id: 'b09', name: '冠蓝鸦', cn: '冠蓝鸦', hab: 0, cost: ['seed', 'invertebrate'], pts: 3, limit: 2, nest: 'platform', wing: 40, mass: 88 },
    { id: 'b10', name: '金翅雀', cn: '美洲金翅雀', hab: 0, cost: ['seed', 'seed'], pts: 2, limit: 3, nest: 'bowl', wing: 22, mass: 18, brown: 'egg1' },
    { id: 'b11', name: '鹌鹑', cn: '北美鹌鹑', hab: 0, cost: ['seed', 'seed'], pts: 3, limit: 4, nest: 'ground', wing: 32, mass: 180, brown: 'eggAll' },
    { id: 'b12', name: '渡鸦', cn: '北美渡鸦', hab: 0, cost: ['any', 'any', 'any'], pts: 7, limit: 2, nest: 'platform', wing: 120, mass: 1100, play: 'tuck1' },
    { id: 'b13', name: '火鸡', cn: '野生火鸡', hab: 0, cost: ['seed', 'invertebrate', 'fruit'], pts: 6, limit: 3, nest: 'ground', wing: 130, mass: 5000, brown: 'ptsRow' },
    { id: 'b14', name: '蜂鸟', cn: '红喉北蜂鸟', hab: 0, cost: ['invertebrate'], pts: 2, limit: 2, nest: 'bowl', wing: 11, mass: 4, play: 'draw2' },
    { id: 'b15', name: '雪鸮', cn: '雪鸮', hab: 0, cost: ['rodent', 'rodent'], pts: 6, limit: 3, nest: 'ground', wing: 150, mass: 1800, brown: 'foodAll' },
    { id: 'b16', name: '灰松鸦', cn: '灰松鸦', hab: 0, cost: ['seed', 'seed', 'fruit'], pts: 5, limit: 2, nest: 'platform', wing: 50, mass: 200, brown: 'cache1' },

    // —— 草原 16 ——
    { id: 'b17', name: '麻雀', cn: '家麻雀', hab: 1, cost: ['seed'], pts: 1, limit: 4, nest: 'cavity', wing: 21, mass: 28, brown: 'egg1' },
    { id: 'b18', name: '云雀', cn: '草原云雀', hab: 1, cost: ['seed', 'invertebrate'], pts: 3, limit: 3, nest: 'ground', wing: 28, mass: 40, brown: 'egg1' },
    { id: 'b19', name: '鹪鹩', cn: '家鹪鹩', hab: 1, cost: ['invertebrate'], pts: 2, limit: 4, nest: 'cavity', wing: 14, mass: 11, brown: 'eggAll' },
    { id: 'b20', name: '燕鸥', cn: '普通燕鸥', hab: 1, cost: ['fish'], pts: 3, limit: 2, nest: 'ground', wing: 80, mass: 120 },
    { id: 'b21', name: '红翼黑鸟', cn: '红翅黑鹂', hab: 1, cost: ['seed', 'invertebrate'], pts: 3, limit: 3, nest: 'bowl', wing: 38, mass: 65, brown: 'egg1' },
    { id: 'b22', name: '金雕', cn: '金雕', hab: 1, cost: ['rodent', 'rodent', 'fish'], pts: 9, limit: 2, nest: 'platform', wing: 190, mass: 4300, brown: 'ptsRow' },
    { id: 'b23', name: '草原隼', cn: '草原隼', hab: 1, cost: ['rodent', 'invertebrate'], pts: 5, limit: 2, nest: 'ground', wing: 75, mass: 240, play: 'egg2' },
    { id: 'b24', name: '大雁', cn: '加拿大雁', hab: 1, cost: ['seed', 'seed', 'seed'], pts: 5, limit: 3, nest: 'ground', wing: 170, mass: 4300, brown: 'eggAll' },
    { id: 'b25', name: '山雀', cn: '簇山雀', hab: 1, cost: ['invertebrate', 'invertebrate'], pts: 2, limit: 4, nest: 'cavity', wing: 24, mass: 20, brown: 'egg1' },
    { id: 'b26', name: '鹌鹑雉', cn: '环颈雉', hab: 1, cost: ['seed', 'fruit'], pts: 4, limit: 4, nest: 'ground', wing: 75, mass: 1200, brown: 'egg2act' },
    { id: 'b27', name: '白鹳', cn: '美洲白鹳', hab: 1, cost: ['fish', 'invertebrate'], pts: 5, limit: 3, nest: 'platform', wing: 175, mass: 3200, play: 'egg1' },
    { id: 'b28', name: '灰雀', cn: '家朱雀', hab: 1, cost: ['seed', 'seed'], pts: 2, limit: 4, nest: 'bowl', wing: 20, mass: 22, brown: 'egg1' },
    { id: 'b29', name: '秃鹰', cn: '白头海雕', hab: 1, cost: ['fish', 'rodent'], pts: 7, limit: 2, nest: 'platform', wing: 200, mass: 4500, play: 'pts3' },
    { id: 'b30', name: '长尾雀', cn: '长尾鹩哥', hab: 1, cost: ['invertebrate', 'fruit'], pts: 3, limit: 3, nest: 'bowl', wing: 32, mass: 50, brown: 'egg1' },
    { id: 'b31', name: '野鸭', cn: '绿头鸭', hab: 1, cost: ['seed', 'invertebrate'], pts: 4, limit: 4, nest: 'ground', wing: 90, mass: 1100, brown: 'eggAll' },
    { id: 'b32', name: '鹤', cn: '沙丘鹤', hab: 1, cost: ['seed', 'invertebrate', 'fruit'], pts: 6, limit: 2, nest: 'ground', wing: 180, mass: 3500, brown: 'egg2act' },

    // —— 湿地 16 ——
    { id: 'b33', name: '绿鹭', cn: '小绿鹭', hab: 2, cost: ['fish'], pts: 3, limit: 3, nest: 'platform', wing: 60, mass: 180, brown: 'draw1' },
    { id: 'b34', name: '苍鹭', cn: '大蓝鹭', hab: 2, cost: ['fish', 'fish'], pts: 5, limit: 3, nest: 'platform', wing: 175, mass: 2200, play: 'draw1' },
    { id: 'b35', name: '翠鸟', cn: '带鱼翠鸟', hab: 2, cost: ['fish', 'invertebrate'], pts: 4, limit: 2, nest: 'cavity', wing: 45, mass: 130, brown: 'draw1' },
    { id: 'b36', name: '天鹅', cn: '哑天鹅', hab: 2, cost: ['seed', 'seed'], pts: 5, limit: 3, nest: 'ground', wing: 200, mass: 11000, brown: 'drawAll' },
    { id: 'b37', name: '鹈鹕', cn: '美洲鹈鹕', hab: 2, cost: ['fish', 'fish', 'fish'], pts: 7, limit: 2, nest: 'platform', wing: 230, mass: 9000, play: 'draw2' },
    { id: 'b38', name: '秧鸡', cn: '弗吉尼亚秧鸡', hab: 2, cost: ['invertebrate', 'seed'], pts: 2, limit: 3, nest: 'bowl', wing: 30, mass: 80, brown: 'draw1' },
    { id: 'b39', name: '白鹭', cn: '雪鹭', hab: 2, cost: ['fish', 'fish'], pts: 4, limit: 3, nest: 'platform', wing: 100, mass: 550, brown: 'draw1' },
    { id: 'b40', name: '鸬鹚', cn: '双冠鸬鹚', hab: 2, cost: ['fish', 'fish', 'any'], pts: 6, limit: 2, nest: 'platform', wing: 135, mass: 2500, brown: 'cache1' },
    { id: 'b41', name: '琵鹭', cn: '玫瑰琵鹭', hab: 2, cost: ['fish', 'invertebrate'], pts: 5, limit: 2, nest: 'platform', wing: 125, mass: 1800, play: 'tuck1' },
    { id: 'b42', name: '燕鸥', cn: '黑燕鸥', hab: 2, cost: ['fish', 'seed'], pts: 3, limit: 2, nest: 'ground', wing: 60, mass: 90, brown: 'draw1' },
    { id: 'b43', name: '潜鸭', cn: '美洲潜鸭', hab: 2, cost: ['fish', 'invertebrate'], pts: 4, limit: 3, nest: 'bowl', wing: 75, mass: 800, brown: 'draw1' },
    { id: 'b44', name: '鹮', cn: '美洲白鹮', hab: 2, cost: ['invertebrate', 'invertebrate'], pts: 4, limit: 3, nest: 'platform', wing: 105, mass: 1700, play: 'draw1' },
    { id: 'b45', name: '夜鹭', cn: '黑冠夜鹭', hab: 2, cost: ['fish', 'rodent'], pts: 4, limit: 3, nest: 'platform', wing: 115, mass: 1500, brown: 'draw1' },
    { id: 'b46', name: '海鸥', cn: '银鸥', hab: 2, cost: ['any', 'any'], pts: 5, limit: 3, nest: 'ground', wing: 145, mass: 1100, brown: 'drawAll' },
    { id: 'b47', name: '鹤鹭', cn: '王鹭', hab: 2, cost: ['fish', 'fish', 'fruit'], pts: 6, limit: 2, nest: 'platform', wing: 180, mass: 4200, brown: 'draw1' },
    { id: 'b48', name: '美洲鹤', cn: '美洲鹤', hab: 2, cost: ['seed', 'fish', 'invertebrate'], pts: 8, limit: 2, nest: 'ground', wing: 220, mass: 6800, play: 'pts3' },
  ];
  const BIRD_MAP = {}; BIRDS.forEach(b => { BIRD_MAP[b.id] = b; });

  /* 鸟类卡牌外链图片（iNaturalist 物种默认照片，CC 授权见 a 字段；加载失败自动回退到内置 SVG 插画） */
  const BIRD_IMG = {
    b01: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/189434971/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/189434971/medium.jpg', a: '(c) Laura Keene, some rights reserved (CC BY-NC), uploaded by Laura Keene' },
    b02: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/178279576/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/178279576/medium.jpg', a: '(c) Kent Ross, some rights reserved (CC BY-NC), uploaded by Kent Ross' },
    b03: { s: 'https://static.inaturalist.org/photos/25544008/square.jpeg', m: 'https://static.inaturalist.org/photos/25544008/medium.jpeg', a: '(c) César Andrés Castillo, all rights reserved, uploaded by César Andrés Castill' },
    b04: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/462234787/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/462234787/medium.jpg', a: '(c) Atlee Hargis, some rights reserved (CC BY-NC), uploaded by Atlee Hargis' },
    b05: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/5651/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/5651/medium.jpg', a: '(c) Michael Hodge, some rights reserved (CC BY-NC-SA)' },
    b06: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/34859026/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/34859026/medium.jpg', a: '(c) John D Reynolds, some rights reserved (CC BY-NC), uploaded by John D Reynold' },
    b07: { s: 'https://static.inaturalist.org/photos/12565675/square.jpg', m: 'https://static.inaturalist.org/photos/12565675/medium.jpg', a: '(c) Matt Brady, all rights reserved, uploaded by Matt Brady' },
    b08: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/359094470/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/359094470/medium.jpg', a: '(c) David Yeager, some rights reserved (CC BY-NC), uploaded by David Yeager' },
    b09: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/530721418/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/530721418/medium.jpg', a: '(c) Judy Gallagher, some rights reserved (CC BY)' },
    b10: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/384965723/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/384965723/medium.jpg', a: '(c) Chris Fisher, some rights reserved (CC BY-NC), uploaded by Chris Fisher' },
    b11: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/188718574/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/188718574/medium.jpg', a: '(c) Andrej Chudý, some rights reserved (CC BY-NC-SA)' },
    b12: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/54389687/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/54389687/medium.jpg', a: '(c) arbyreed, some rights reserved (CC BY-NC-SA)' },
    b13: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/31353610/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/31353610/medium.jpg', a: '(c) Matt K, some rights reserved (CC BY-NC), uploaded by Matt K' },
    b14: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/221352761/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/221352761/medium.jpg', a: '(c) Kent Ross, some rights reserved (CC BY-NC), uploaded by Kent Ross' },
    b15: { s: 'https://static.inaturalist.org/photos/55548399/square.jpg', m: 'https://static.inaturalist.org/photos/55548399/medium.jpg', a: '(c) David Beadle, all rights reserved, uploaded by David Beadle' },
    b16: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/444966796/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/444966796/medium.jpg', a: '(c) marshallm7, some rights reserved (CC BY-NC)' },
    b17: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/4608133/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/4608133/medium.jpg', a: '(c) Ximo Galarza, some rights reserved (CC BY-NC-SA)' },
    b18: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/183478476/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/183478476/medium.jpg', a: '(c) Pat Farris, some rights reserved (CC BY), uploaded by Pat Farris' },
    b19: { s: 'https://static.inaturalist.org/photos/103258086/square.jpeg', m: 'https://static.inaturalist.org/photos/103258086/medium.jpeg', a: '(c) Juan Miguel Artigas Azas, all rights reserved, uploaded by Juan Miguel Artig' },
    b20: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/144056225/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/144056225/medium.jpg', a: '(c) Kentish Plumber, some rights reserved (CC BY-NC-ND)' },
    b21: { s: 'https://static.inaturalist.org/photos/368048127/square.jpg', m: 'https://static.inaturalist.org/photos/368048127/medium.jpg', a: '(c) sdrov, all rights reserved, uploaded by sdrov' },
    b22: { s: 'https://static.inaturalist.org/photos/168362446/square.jpg', m: 'https://static.inaturalist.org/photos/168362446/medium.jpg', a: '(c) Carlos N. G. Bocos, all rights reserved, uploaded by Carlos N. G. Bocos' },
    b23: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/112241286/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/112241286/medium.jpg', a: '(c) Leslie S, some rights reserved (CC BY-NC), uploaded by Leslie S' },
    b24: { s: 'https://static.inaturalist.org/photos/181719420/square.jpg', m: 'https://static.inaturalist.org/photos/181719420/medium.jpg', a: '(c) Dimitris Salas, all rights reserved, uploaded by Dimitris Salas' },
    b25: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/178382206/square.jpeg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/178382206/medium.jpeg', a: '(c) Stephen Taylor, some rights reserved (CC BY-NC), uploaded by Stephen Taylor' },
    b26: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/176733796/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/176733796/medium.jpg', a: '(c) Frank Lin, some rights reserved (CC BY-NC), uploaded by Frank Lin' },
    b27: { s: 'https://static.inaturalist.org/photos/108641164/square.jpg', m: 'https://static.inaturalist.org/photos/108641164/medium.jpg', a: '(c) Jeff Stauffer, all rights reserved, uploaded by Jeff Stauffer' },
    b28: { s: 'https://static.inaturalist.org/photos/178968933/square.jpg', m: 'https://static.inaturalist.org/photos/178968933/medium.jpg', a: '(c) Juan Miguel Artigas Azas, all rights reserved, uploaded by Juan Miguel Artig' },
    b29: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/28935620/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/28935620/medium.jpg', a: '(c) Joe Zigmont, some rights reserved (CC BY-NC), uploaded by Joe Zigmont' },
    b30: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/191985938/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/191985938/medium.jpg', a: '(c) Ad Konings, some rights reserved (CC BY-NC), uploaded by Ad Konings' },
    b31: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/95268822/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/95268822/medium.jpg', a: '(c) anonymous, some rights reserved (CC BY-SA)' },
    b32: { s: 'https://static.inaturalist.org/photos/269274277/square.jpg', m: 'https://static.inaturalist.org/photos/269274277/medium.jpg', a: '(c) samzhang, all rights reserved' },
    b33: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/175041644/square.jpeg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/175041644/medium.jpeg', a: '(c) Tom Kennedy, some rights reserved (CC BY), uploaded by Tom Kennedy' },
    b34: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/65060931/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/65060931/medium.jpg', a: '(c) Dan Roach, some rights reserved (CC BY-NC), uploaded by Dan Roach' },
    b35: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/244248986/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/244248986/medium.jpg', a: '(c) Dave Roberts, some rights reserved (CC BY-NC), uploaded by Dave Roberts' },
    b36: { s: 'https://static.inaturalist.org/photos/264781420/square.jpg', m: 'https://static.inaturalist.org/photos/264781420/medium.jpg', a: '(c) Mark Sikking, all rights reserved, uploaded by Mark Sikking' },
    b37: { s: 'https://static.inaturalist.org/photos/68158229/square.jpg', m: 'https://static.inaturalist.org/photos/68158229/medium.jpg', a: '(c) Mason Maron, all rights reserved, uploaded by Mason Maron' },
    b38: { s: 'https://static.inaturalist.org/photos/490855041/square.jpg', m: 'https://static.inaturalist.org/photos/490855041/medium.jpg', a: '(c) Roderick Hornby, all rights reserved, uploaded by Roderick Hornby' },
    b39: { s: 'https://static.inaturalist.org/photos/107527504/square.jpeg', m: 'https://static.inaturalist.org/photos/107527504/medium.jpeg', a: '(c) Juan Miguel Artigas Azas, all rights reserved, uploaded by Juan Miguel Artig' },
    b40: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/182713821/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/182713821/medium.jpg', a: '(c) José Antonio Linage Espinosa, some rights reserved (CC BY-NC), uploaded by J' },
    b41: { s: 'https://static.inaturalist.org/photos/32776247/square.jpg', m: 'https://static.inaturalist.org/photos/32776247/medium.jpg', a: '(c) drdad, all rights reserved' },
    b42: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/3789202/square.jpeg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/3789202/medium.jpeg', a: '(c) David Yeany, some rights reserved (CC BY-NC), uploaded by David Yeany' },
    b43: { s: 'https://static.inaturalist.org/photos/31458727/square.jpg', m: 'https://static.inaturalist.org/photos/31458727/medium.jpg', a: '(c) elizlooks, all rights reserved' },
    b44: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/13109245/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/13109245/medium.jpg', a: '(c) Greg Lasley, some rights reserved (CC BY-NC), uploaded by Greg Lasley' },
    b45: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/49357930/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/49357930/medium.jpg', a: 'no rights reserved, uploaded by Kyle Nessen' },
    b46: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/183734844/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/183734844/medium.jpg', a: '(c) Guy Lemelin, some rights reserved (CC BY-NC), uploaded by Guy Lemelin' },
    b47: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/56653891/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/56653891/medium.jpg', a: '(c) daverowe, some rights reserved (CC BY-NC)' },
    b48: { s: 'https://inaturalist-open-data.s3.amazonaws.com/photos/132879083/square.jpg', m: 'https://inaturalist-open-data.s3.amazonaws.com/photos/132879083/medium.jpg', a: '(c) U.S. Fish and Wildlife Service Headquarters, some rights reserved (CC BY)' },
  };

  /* ---------- 鸟类技能文字（与引擎能力代码一一对应，点击卡牌可查看） ---------- */
  const PLAY_TEXT = {
    draw1: '打出时：从鸟牌库抽 1 张牌',
    draw2: '打出时：从鸟牌库抽 2 张牌',
    egg1: '打出时：在任意一只鸟上放 1 颗蛋',
    egg2: '打出时：在任意一只鸟上放 2 颗蛋',
    pts3: '打出时：立即获得 3 分',
    tuck1: '打出时：将手牌中 1 张牌塞到本鸟下方（终局每张 +1 分）',
  };
  const BROWN_TEXT = {
    food1: '启动时：执行「获取食物」行动时，额外从喂食器取 1 枚食物',
    foodAll: '启动时：执行「获取食物」行动时，额外从喂食器取 1 枚食物',
    egg1: '启动时：执行「下蛋」行动时，额外在 1 只鸟上放 1 颗蛋',
    eggAll: '启动时：执行「下蛋」行动时，额外在 1 只鸟上放 1 颗蛋',
    egg2act: '启动时：执行「下蛋」行动时，额外在 1 只鸟上放 2 颗蛋',
    ptsRow: '启动时：执行对应栖息地行动时，该栖息地每有 1 只鸟 +1 分',
    draw1: '启动时：执行「抽鸟牌」行动时，额外抽 1 张牌',
    drawAll: '启动时：执行「抽鸟牌」行动时，额外抽 1 张牌',
    cache1: '启动时：执行「抽鸟牌」行动时，从喂食器取 1 枚食物存入本鸟（终局每枚 +1 分）',
  };
  function powerTexts(b) {
    return {
      play: b.play ? (PLAY_TEXT[b.play] || '打出时：触发特殊能力') : '',
      brown: b.brown ? (BROWN_TEXT[b.brown] || '启动时：触发特殊能力') : '',
    };
  }
  function costText(cost) {
    return (cost || []).map(c => c === 'any' ? '任意 1 枚' : FOOD_MAP[c].name).join(' + ') || '无';
  }

  /* ---------- 回合目标（蓝面简化：每达成 1 项 +1，上限 5）---------- */
  const GOALS = [
    { key: 'wetland', name: '湿地鸟儿', desc: '湿地栖息地的鸟数量（每只 +1）' },
    { key: 'bowlEggs', name: '碗巢之蛋', desc: '碗巢/任意巢鸟上的蛋总数（每颗 +1）' },
    { key: 'brown', name: '活跃引擎', desc: '带棕色启动能力的鸟数量（每只 +1）' },
    { key: 'forest', name: '林间访客', desc: '森林栖息地的鸟数量（每只 +1）' },
    { key: 'eggSets', name: '蛋之套组', desc: '森林/草原/湿地各至少 1 颗蛋的套数（每套 +1）' },
    { key: 'small', name: '小巧玲珑', desc: '印刷分数 ≤3 的鸟数量（每只 +1）' },
    { key: 'seedCost', name: '谷物食谱', desc: '已打鸟食物成本中的种子数（每枚 +1）' },
    { key: 'eggs', name: '产蛋大户', desc: '所有鸟身上的蛋总数（每 2 颗 +1）' },
  ];
  /* ---------- 奖励卡（开局二选一）---------- */
  const BONUSES = [
    { key: 'nest4', name: '筑巢大师', desc: '集齐 4 种不同巢型 +10 分' },
    { key: 'forest5', name: '护林人', desc: '森林有 4 只及以上鸟 +8 分' },
    { key: 'eggs8', name: '孵蛋专家', desc: '终局场上共有 8 颗及以上蛋 +8 分' },
    { key: 'bigWing', name: '巨翼之赏', desc: '翼展 ≥100cm 的鸟每只 +3 分' },
    { key: 'brown4', name: '协同引擎', desc: '棕色能力鸟达到 4 只 +8 分' },
    { key: 'bigMass', name: '重量级', desc: '体重 ≥1000g 的鸟每只 +3 分' },
  ];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function emptyFood() { const f = {}; FOODS.forEach(x => { f[x.key] = 0; }); return f; }
  function foodTotal(f) { return FOODS.reduce((s, x) => s + ((f && f[x.key]) || 0), 0); }
  function allBirds(p) { return p.rows.reduce((arr, row) => arr.concat(row.filter(Boolean)), []); }
  function horn(p) { return p.rows.map(r => r.length); }

  function createGame(opts) {
    opts = opts || {};
    const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : function () {};
    const pname = opts.playerName || '你';
    const net = opts.net && opts.net.enabled ? {
      enabled: true,
      online: !!opts.net.online,
      mySide: opts.net.mySide === 'guest' ? 'guest' : 'host',
      mySeat: typeof opts.net.mySeat === 'number' ? opts.net.mySeat : 0,
      oppName: opts.net.oppName || '对手',
      hostName: opts.net.hostName || pname,
      guestName: opts.net.guestName || '对手',
      spectator: !!opts.net.spectator,
      onState: typeof opts.net.onState === 'function' ? opts.net.onState : function () {},
      onCommand: typeof opts.net.onCommand === 'function' ? opts.net.onCommand : function () {},
    } : null;
    const online = !!(net && net.online);
    const isHost = !net || net.mySide === 'host';
    const isGuest = !!(net && net.mySide === 'guest');
    const spectator = !!(net && net.spectator);
    const myIdx = online ? net.mySeat : (isGuest ? 1 : 0);
    // 本地多人同屏 / 联机多人：2~5 位玩家轮流，aiSeats 指定由 AI 托管的空席
    const local = opts.local && opts.local.count >= 2 ? {
      count: Math.min(5, opts.local.count),
      names: (opts.local.names || []).slice(0, 5),
      online: online,
      aiSeats: (opts.local.aiSeats || []).slice(0, 5),
    } : null;
    if (local) while (local.names.length < local.count) local.names.push('玩家 ' + (local.names.length + 1));
    const oppIdx = local ? (myIdx + 1) % local.count : 1 - myIdx;
    let handoverBusy = false;

    let state = null, mount = null, mountWrap = null, actionBar = null, ended = false, timers = [];
    function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); }
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function netEmit() { if (net && isHost && state) net.onState(exportState()); }
    function exportState() { return clone(state); }
    function importState(raw) { return clone(raw); }
    function myTurnLocal() {
      if (!state || ended || handoverBusy || spectator || state.phase === 'over') return false;
      if (online) return state.turn === myIdx;
      // 本地多人同屏：所有玩家共用一台设备，交接完成后当前行动者（state.turn）即可操作
      if (local) return true;
      return state.phase === 'setup' || state.turn === myIdx;
    }
    function curIdx() { return local ? state.turn : myIdx; }
    function localHandover(subtitle) {
      if (!local || !state) return;
      const i = state.turn;
      if (local.aiSeats && local.aiSeats[i]) {
        if (state.phase === 'setup') {
          if (state.players[i] && !state.players[i].bonus) {
            autoSetup(state.players[i]);
            setupAction(i, 'setup-confirm', {});
          }
        } else later(() => aiTurn(i), 420);
        return;
      }
      if (online) return;
      handoverBusy = true;
      render();
      GameUI.handover(local.names[i], GameUI.COLORS[i], subtitle).then(() => {
        handoverBusy = false;
        render();
      });
    }
    function log(msg) {
      if (!state) return;
      state.log.unshift(msg);
      if (state.log.length > 14) state.log.pop();
    }

    function makePlayer(name, isAI) {
      const food = emptyFood();
      FOODS.forEach(f => { food[f.key] = 1; }); // 每种食物各 1
      const deck = shuffle(BIRDS.map(b => b.id));
      return {
        name: name, isAI: !!isAI, score: 0, food: food,
        hand: deck.splice(0, 5),
        rows: [[null, null, null, null, null], [null, null, null, null, null], [null, null, null, null, null]],
        bonusChoices: shuffle(BONUSES.map(b => b.key)).slice(0, 2),
        bonus: null,
        setupKeep: [],       // 开局勾选保留的手牌下标
        setupDiscard: [],    // 开局勾选弃置的食物 key
        setupBonus: null,    // 开局势选中的奖励卡
        actionsUsed: 0,
        goalScores: [],
      };
    }
    function newState() {
      const deck = shuffle(BIRDS.map(b => b.id));
      const feeder = [];
      for (let i = 0; i < 5; i++) feeder.push(FOODS[Math.floor(Math.random() * FOODS.length)].key);
      const st = {
        round: 1, turn: 0, phase: 'setup', // setup | action | play_bird | choose_food | choose_draw | swap | over
        cube: null, // 当前行动方块所在栖息地行（0森林 1草原 2湿地），无行动时为空
        deck: deck,
        tray: deck.splice(0, 3),
        feeder: feeder,
        goalOrder: shuffle(GOALS.map(g => g.key)).slice(0, 4),
        players: local
          ? local.names.map((nm, i) => makePlayer(nm, !!(local.aiSeats && local.aiSeats[i])))
          : [
              makePlayer(isHost ? (net ? net.hostName : pname) : (net ? net.guestName : '电脑鸟舍'), false),
              makePlayer(isHost ? (net ? net.guestName : '电脑鸟舍') : (net ? net.hostName : pname), !net),
            ],
        pending: null,
        log: [],
        ended: false,
      };
      // 默认给人类玩家填入合法的推荐开局（留 4 鸟弃 4 食 + 首张奖励卡），可再手动调整，避免卡在“确认开局”
      st.players.forEach(p => { if (!p.isAI) autoSetup(p); });
      return st;
    }

    /* ---------- 食物支付 / 骰塔 ----------
     * 原版：指定食物用本食物 1 枚支付，或任意 2 枚食物抵 1 枚指定食物；'any' 用任意 1 枚
     * 最优支付 = 先用本食物抵本需求，剩余缺口用 2 枚任意食物/枚，再加 any 枚任意食物
     */
    function planFood(p, cost) {
      const req = {};
      let any = 0;
      cost.forEach(c => { if (c === 'any') any++; else req[c] = (req[c] || 0) + 1; });
      const plan = emptyFood();
      let short = 0, reserve = 0;
      FOODS.forEach(f => {
        const k = f.key, have = p.food[k] || 0, need = req[k] || 0;
        const use = Math.min(have, need);
        plan[k] = use;
        short += need - use;
        reserve += have - use;
      });
      if (reserve < short * 2 + any) return null;
      // 从剩余食物池扣：先付 2 换 1，再付 any
      let needTokens = short * 2 + any;
      for (let i = 0; i < FOODS.length && needTokens > 0; i++) {
        const k = FOODS[i].key;
        const avail = (p.food[k] || 0) - plan[k];
        const take = Math.min(avail, needTokens);
        plan[k] += take;
        needTokens -= take;
      }
      return plan;
    }
    function canPayFood(p, cost) { return !!planFood(p, cost); }
    function payFoodPlan(p, plan) {
      Object.keys(plan).forEach(k => { p.food[k] -= plan[k] || 0; });
    }
    function rollFeeder() {
      state.feeder = [];
      for (let i = 0; i < 5; i++) state.feeder.push(FOODS[Math.floor(Math.random() * FOODS.length)].key);
    }
    function takeFromFeeder(n) {
      const got = [];
      for (let i = 0; i < n; i++) {
        if (!state.feeder.length) rollFeeder();
        const idx = Math.floor(Math.random() * state.feeder.length);
        got.push(state.feeder.splice(idx, 1)[0]);
      }
      return got;
    }
    function gainFood(p, key) { p.food[key] = (p.food[key] || 0) + 1; }

    /* ---------- 蛋 / 能力 ---------- */
    function totalEggs(p) { return allBirds(p).reduce((s, b) => s + (b.eggs || 0), 0); }
    function eggsOn(p, nestSet) {
      return allBirds(p).filter(b => nestSet.indexOf(BIRD_MAP[b.id].nest) >= 0).reduce((s, b) => s + (b.eggs || 0), 0);
    }
    function layEggs(p, n) {
      const slots = allBirds(p).filter(b => b.eggs < BIRD_MAP[b.id].limit);
      let i = 0, placed = 0;
      while (placed < n && slots.length && i < 500) {
        for (let k = slots.length - 1; k >= 0; k--) {
          if (slots[k].eggs >= BIRD_MAP[slots[k].id].limit) slots.splice(k, 1);
        }
        if (!slots.length) break;
        const b = slots[i % slots.length];
        b.eggs++; placed++; i++;
      }
      return placed;
    }
    function removeEggsForCost(p, n) {
      const slots = allBirds(p).filter(b => b.eggs > 0).sort((a, b) => b.eggs - a.eggs);
      let left = n, guard = 0;
      while (left > 0 && slots.length && guard++ < 500) {
        slots[0].eggs--; left--;
        if (slots[0].eggs === 0) slots.shift();
        else slots.sort((a, b) => b.eggs - a.eggs);
      }
      return left === 0;
    }
    function drawBirds(p, n) {
      for (let i = 0; i < n; i++) {
        if (!state.deck.length || p.hand.length >= 7) break;
        p.hand.push(state.deck.pop());
      }
      refillTray();
    }
    function refillTray() {
      while (state.tray.length < 3 && state.deck.length) state.tray.push(state.deck.pop());
    }
    function applyPlayPower(p, bird) {
      if (!bird.play) return;
      switch (bird.play) {
        case 'draw1': drawBirds(p, 1); break;
        case 'draw2': drawBirds(p, 2); break;
        case 'egg1': layEggs(p, 1); break;
        case 'egg2': layEggs(p, 2); break;
        case 'pts3': p.score += 3; break;
        case 'tuck1':
          if (p.hand.length) { p.hand.pop(); p.score += 1; }
          break;
      }
    }
    /** 棕色（启动）能力：执行对应栖息地行动时按从左到右顺序触发（原版 BGA 规则） */
    function applyBrownPowers(p, habIdx) {
      const row = p.rows[habIdx];
      for (let i = 0; i < row.length; i++) {
        const slot = row[i];
        if (!slot) continue;
        const b = BIRD_MAP[slot.id];
        if (b.brown !== (habIdx === 0 ? 'food1' : habIdx === 1 ? 'egg1' : 'draw1') &&
            !(habIdx === 0 && b.brown === 'foodAll') &&
            !(habIdx === 1 && ['eggAll', 'egg2act', 'ptsRow'].indexOf(b.brown) >= 0) &&
            !(habIdx === 2 && ['drawAll', 'cache1', 'ptsRow'].indexOf(b.brown) >= 0)) continue;
        switch (b.brown) {
          case 'food1': { const g = takeFromFeeder(1); if (g[0]) gainFood(p, g[0]); break; }
          case 'foodAll': { const g = takeFromFeeder(1); if (g[0]) gainFood(p, g[0]); break; }
          case 'egg1': layEggs(p, 1); break;
          case 'eggAll': layEggs(p, 1); break;
          case 'egg2act': layEggs(p, 2); break;
          case 'ptsRow': p.score += row.filter(Boolean).length; break;
          case 'draw1': drawBirds(p, 1); break;
          case 'drawAll': drawBirds(p, 1); break;
          case 'cache1': { const g = takeFromFeeder(1); if (g[0]) slot.cached = (slot.cached || 0) + 1; break; }
        }
      }
    }
    /** 2 枚任意食物换 1 枚指定食物（原版：不消耗行动，任意时刻可执行） */
    function canSwapFood(p) { return foodTotal(p.food) >= 2; }
    function swapFood(p, target) {
      if (!FOOD_MAP[target] || !canSwapFood(p)) return false;
      // 优先消耗非目标食物，保留已有目标食物
      let need = 2;
      for (let i = 0; i < FOODS.length && need > 0; i++) {
        const k = FOODS[i].key;
        if (k === target) continue;
        const take = Math.min(need, p.food[k] || 0);
        p.food[k] -= take; need -= take;
      }
      for (let i = 0; i < FOODS.length && need > 0; i++) {
        const k = FOODS[i].key;
        const take = Math.min(need, p.food[k] || 0);
        p.food[k] -= take; need -= take;
      }
      if (need > 0) return false;
      gainFood(p, target);
      return true;
    }

    /* ---------- 回合目标 & 奖励卡 ---------- */
    function goalValue(p, key) {
      const birds = allBirds(p);
      switch (key) {
        case 'wetland': return p.rows[2].filter(Boolean).length;
        case 'forest': return p.rows[0].filter(Boolean).length;
        case 'bowlEggs': return eggsOn(p, ['bowl', 'star']);
        case 'brown': return birds.filter(b => !!BIRD_MAP[b.id].brown).length;
        case 'eggSets': return Math.min(p.rows[0].reduce((s, b) => s + (b ? b.eggs : 0), 0),
          p.rows[1].reduce((s, b) => s + (b ? b.eggs : 0), 0),
          p.rows[2].reduce((s, b) => s + (b ? b.eggs : 0), 0));
        case 'small': return birds.filter(b => BIRD_MAP[b.id].pts <= 3).length;
        case 'seedCost': return birds.reduce((s, b) => s + BIRD_MAP[b.id].cost.filter(c => c === 'seed').length, 0);
        case 'eggs': return Math.floor(totalEggs(p) / 2);
      }
      return 0;
    }
    function scoreGoal(p, key) {
      const pts = Math.min(10, goalValue(p, key));
      p.score += pts;
      p.goalScores.push({ key: key, pts: pts });
      return pts;
    }
    function bonusScore(p) {
      if (!p.bonus) return 0;
      const birds = allBirds(p).map(s => BIRD_MAP[s.id]);
      switch (p.bonus) {
        case 'nest4': return new Set(birds.map(b => b.nest === 'star' ? 'bowl' : b.nest)).size >= 4 ? 10 : 0;
        case 'forest5': return p.rows[0].filter(Boolean).length >= 4 ? 8 : 0;
        case 'eggs8': return totalEggs(p) >= 8 ? 8 : 0;
        case 'bigWing': return birds.filter(b => b.wing >= 100).length * 3;
        case 'brown4': return birds.filter(b => !!b.brown).length >= 4 ? 8 : 0;
        case 'bigMass': return birds.filter(b => b.mass >= 1000).length * 3;
      }
      return 0;
    }

    /* ---------- 开局设置：5 张鸟牌 / 5 种食物各 1 / 2 张奖励卡 ----------
     * 原版规则：每保留 1 张鸟牌，必须弃掉 1 枚食物（保留越多，开局食物越少），
     *          并从 2 张奖励卡中选 1 张保留。
     */
    function autoSetup(p) {
      const ranked = p.hand.map((id, i) => {
        const b = BIRD_MAP[id];
        return { i: i, v: b.pts - b.cost.length * 0.8 + (b.play ? 1.5 : 0) + (b.brown ? 1 : 0) };
      }).sort((a, b) => b.v - a.v);
      const keep = Math.min(4, ranked.length);
      p.setupKeep = ranked.slice(0, keep).map(x => x.i).sort((a, b) => a - b);
      const need = p.setupKeep.length;
      // 优先弃掉鼠、鱼等前期较难使用的食物，保留种子、虫
      const order = ['rodent', 'fish', 'fruit', 'invertebrate', 'seed'];
      p.setupDiscard = [];
      for (let i = 0; i < order.length && p.setupDiscard.length < need; i++) {
        if ((p.food[order[i]] || 0) > 0) p.setupDiscard.push(order[i]);
      }
      if (!p.setupBonus) p.setupBonus = p.bonusChoices[0];
    }
    function setupValid(p) {
      return !!p && p.setupKeep.length === p.setupDiscard.length &&
        p.bonusChoices.indexOf(p.setupBonus) >= 0;
    }
    function advanceSetup(pi) {
      const p = state.players[pi];
      const kept = p.hand.length - p.setupKeep.length;
      p.hand = p.hand.filter((_, i) => p.setupKeep.indexOf(i) >= 0);
      p.setupDiscard.forEach(k => { p.food[k] = Math.max(0, (p.food[k] || 0) - 1); });
      p.bonus = p.setupBonus;
      p.setupKeep = []; p.setupDiscard = []; p.setupBonus = null;
      log(p.name + ' 开局保留 ' + p.hand.length + ' 只鸟、弃 ' + kept +
        ' 枚食物，奖励卡「' + (BONUSES.find(b => b.key === p.bonus) || {}).name + '」');
      if (local) {
        const next = state.players.findIndex(x => !x.bonus);
        if (next >= 0) {
          state.turn = next;
          if (mount) render();
          netEmit();
          localHandover('请完成开局设置：留鸟弃食 + 选奖励卡');
        } else {
          state.phase = 'action';
          state.turn = 0;
          if (mount) render();
          netEmit();
          localHandover('开局设置完成，第一位玩家开始行动');
        }
        return true;
      }
      if (state.players.every(x => x.bonus)) {
        state.phase = 'action';
        state.turn = 0;
      }
      if (mount) { render(); netEmit(); }
      if (!net && state.players[1].isAI && !state.players[1].bonus) later(aiTurn, 300);
      return true;
    }
    function setupAction(pi, t, data) {
      const p = state.players[pi];
      if (p.bonus) return false; // 已完成开局设置，不可再改
      data = data || {};
      if (t === 'setup-bird') {
        const i = +data.hand;
        if (i < 0 || i >= p.hand.length) return false;
        const at = p.setupKeep.indexOf(i);
        if (at >= 0) p.setupKeep.splice(at, 1); else p.setupKeep.push(i);
        return true;
      }
      if (t === 'setup-food') {
        const k = data.key;
        if (!FOOD_MAP[k] || !(p.food[k] > 0)) return false;
        const at = p.setupDiscard.indexOf(k);
        if (at >= 0) p.setupDiscard.splice(at, 1); else p.setupDiscard.push(k);
        return true;
      }
      if (t === 'setup-bonus' || t === 'bonus') {
        if (p.bonusChoices.indexOf(data.key) < 0) return false;
        p.setupBonus = data.key;
        return true;
      }
      if (t === 'setup-auto') { autoSetup(p); return true; }
      if (t === 'setup-confirm') {
        if (!setupValid(p)) return false;
        return advanceSetup(pi);
      }
      return false;
    }

    /* ---------- 核心行动 ---------- */

    function canPlayBird(p, bird, col) {
      if (col == null || col < 0 || col >= 5 || p.rows[bird.hab][col]) return false;
      if (!canPayFood(p, bird.cost)) return false;
      const eggCost = EGG_COST[col];
      return eggCost <= totalEggs(p);
    }
    function playBird(pi, handIdx, col) {
      const p = state.players[pi];
      const bid = p.hand[handIdx];
      if (!bid) return false;
      const bird = BIRD_MAP[bid];
      if (!canPlayBird(p, bird, col)) return false;
      p.hand.splice(handIdx, 1);
      payFoodPlan(p, planFood(p, bird.cost));
      removeEggsForCost(p, EGG_COST[col]);
      const slot = { id: bid, eggs: 0, cached: 0 };
      p.rows[bird.hab][col] = slot;
      applyPlayPower(p, bird);
      p.score += bird.pts;
      log(p.name + ' 打出「' + bird.cn + '」(' + bird.pts + '分)');
      return true;
    }
    /** 森林行动：从喂食器自选 1 枚食物，再按从左到右触发森林棕色能力（额外取食） */
    function actFood(pi, wantKey) {
      const p = state.players[pi];
      let got = [];
      if (wantKey && state.feeder.indexOf(wantKey) >= 0) {
        state.feeder.splice(state.feeder.indexOf(wantKey), 1);
        got.push(wantKey);
      } else {
        got = takeFromFeeder(1);
      }
      if (!state.feeder.length) rollFeeder();
      got.forEach(k => gainFood(p, k));
      applyBrownPowers(p, 0);
      log(p.name + ' 获取食物：' + got.map(k => FOOD_MAP[k].icon).join(''));
    }
    /** 草原行动：基础下 2 枚蛋，再按从左到右触发草原棕色能力（额外下蛋） */
    function actEgg(pi) {
      const p = state.players[pi];
      const laid = layEggs(p, 2);
      applyBrownPowers(p, 1);
      log(p.name + ' 下蛋 ' + laid + ' 枚（含草原棕色能力）');
    }
    /** 湿地行动：基础抽 1 张（可选供应区或牌库），再按从左到右触发湿地棕色能力 */
    function actDraw(pi, fromTray) {
      const p = state.players[pi];
      let drawn = 0;
      if (p.hand.length < 7) {
        if (fromTray && state.tray.length) {
          const pick = fromTray === true ? 0 : state.tray.indexOf(fromTray);
          const idx = pick >= 0 ? pick : 0;
          p.hand.push(state.tray.splice(idx, 1)[0]);
          refillTray();
          drawn++;
        } else if (state.deck.length) {
          p.hand.push(state.deck.pop());
          drawn++;
        }
      }
      applyBrownPowers(p, 2);
      refillTray();
      log(p.name + ' 抽取 ' + drawn + ' 张鸟牌（含湿地棕色能力）');
    }

    function endAction() {
      const p = state.players[state.turn];
      p.actionsUsed++;
      state.cube = null; // 本次行动完成，收回行动方块
      const limit = ROUND_ACTIONS[state.round - 1];
      if (local) {
        if (state.players.every(x => x.actionsUsed >= limit)) {
          state.turn = 0;
          endRound();
        } else {
          let next = state.turn;
          for (let k = 1; k <= local.count; k++) {
            const cand = (state.turn + k) % local.count;
            if (state.players[cand].actionsUsed < limit) { next = cand; break; }
          }
          state.turn = next;
          localHandover('轮到你行动 · 本回合还剩 ' + Math.max(0, limit - state.players[next].actionsUsed) + ' 次行动');
        }
        return;
      }
      // 原版：双方轮流各用完本回合行动次数（8/7/6/5）后才结算回合目标
      if (state.players.every(x => x.actionsUsed >= limit)) {
        state.turn = 0;
        endRound();
      } else {
        let next = 1 - state.turn;
        if (state.players[next].actionsUsed >= limit) next = state.turn;
        state.turn = next;
      }
    }
    function endRound() {
      const key = state.goalOrder[state.round - 1];
      const gname = (GOALS.find(g => g.key === key) || {}).name || key;
      // 竞争版计分板（绿色面）：按达成值排名发名次分（同分并列取较高名次分）
      const table = { 2: [4, 1], 3: [4, 2, 1], 4: [4, 3, 2, 1], 5: [4, 3, 2, 1, 0] }[state.players.length] || [4, 3, 2, 1, 0];
      const vals = state.players.map(p => goalValue(p, key));
      state.players.forEach((p, i) => {
        const v = vals[i];
        const place = vals.filter(x => x > v).length; // 比你高的人数 = 名次-1
        const pts = table[place] != null ? table[place] : 0;
        p.score += pts;
        p.goalScores.push({ key: key, pts: pts, value: v, round: state.round });
        log(p.name + ' 回合目标「' + gname + '」达成 ' + v + ' → 第 ' + (place + 1) + ' 名 +' + pts + ' 分');
      });
      if (state.round >= 4) { endGame(); return; }
      state.round++;
      state.players.forEach(p => { p.actionsUsed = 0; });
      state.turn = 0;
      state.phase = 'action';
      // 原版：每轮结束时弃掉供应区全部明牌并重新翻 3 张
      state.tray = [];
      refillTray();
      log('— 第 ' + state.round + ' 回合开始（' + ROUND_ACTIONS[state.round - 1] + ' 次行动）—');
      if (local) localHandover('第 ' + state.round + ' 回合开始（' + ROUND_ACTIONS[state.round - 1] + ' 次行动）');
      else if (!net && state.players[1].isAI && state.turn === 1) later(aiTurn, 450);
    }
    function endGame() {
      if (ended) return;
      ended = true;
      state.ended = true;
      state.phase = 'over';
      state.players.forEach(p => {
        // 原版终局：鸟卡分 + 蛋 + 储存食物 + 缓存食物/塞入卡 + 奖励卡（回合目标已逐轮计入）
        const birdPts = allBirds(p).reduce((s, b) => s + BIRD_MAP[b.id].pts, 0);
        const bonusPts = bonusScore(p);
        const eggPts = totalEggs(p);
        const foodPts = foodTotal(p.food);
        const cachePts = allBirds(p).reduce((s, b) => s + (b.cached || 0) + (b.tucked || 0), 0);
        const goalPts = (p.goalScores || []).reduce((s, g) => s + (g.pts || 0), 0);
        p.breakdown = { birdPts, bonusPts, eggPts, foodPts, cachePts, goalPts };
        p.score += bonusPts + eggPts + foodPts + cachePts;
      });
      if (local) {
        const ranked = state.players.slice().sort((a, b) => b.score - a.score || foodTotal(b.food) - foodTotal(a.food));
        const mine = state.players[myIdx] || state.players[0];
        log('终局：' + ranked.map(p => p.name + ' ' + p.score).join(' / '));
        render(); netEmit();
        later(() => onEnd({ win: ranked[0] === mine, local: !online,
          playerScore: mine.score, aiScore: ranked[0] ? ranked[0].score : 0,
          scoreText: ranked.map(p => p.name + ' ' + p.score).join(' · '),
          playerName: mine.name, round: state.round, birds: allBirds(mine).length,
          ranking: ranked.map(p => ({ name: p.name, score: p.score })) }), 400);
        return;
      }
      const me = state.players[myIdx], opp = state.players[oppIdx];
      const myFood = foodTotal(me.food), oppFood = foodTotal(opp.food);
      const win = me.score !== opp.score ? me.score > opp.score : myFood >= oppFood;
      log('终局：' + state.players[0].name + ' ' + state.players[0].score + ' : ' +
        state.players[1].name + ' ' + state.players[1].score);
      render(); netEmit();
      later(() => onEnd({ win: win, playerScore: me.score, aiScore: opp.score,
        playerName: me.name, round: state.round, birds: allBirds(me).length }), 400);
    }

    /* ---------- AI ---------- */
    function aiTurn(seat) {
      seat = typeof seat === 'number' ? seat : 1;
      if (ended || state.phase === 'over') return;
      const p = state.players[seat];
      if (state.phase === 'setup') {
        // 开局设置阶段由 AI 自行完成自己的留鸟弃食，不依赖 state.turn
        if (!p.bonus) {
          autoSetup(p);
          setupAction(seat, 'setup-confirm', {});
        }
        return;
      }
      if (state.turn !== seat) return;
      const goal = state.goalOrder[state.round - 1];
      // 1) 优先打能负担且分数高的鸟
      let best = null, bestSc = -1;
      p.hand.forEach((bid, i) => {
        const b = BIRD_MAP[bid];
        for (let col = 0; col < 5; col++) {
          if (!canPlayBird(p, b, col)) continue;
          let sc = b.pts + (b.play ? 2 : 0) + (b.brown ? 1.5 : 0) - EGG_COST[col] * 1.2;
          if (goal === 'forest' && b.hab === 0) sc += 2;
          if (goal === 'wetland' && b.hab === 2) sc += 2;
          if (goal === 'brown' && b.brown) sc += 3;
          if (goal === 'small' && b.pts <= 3) sc += 2;
          if (sc > bestSc) { bestSc = sc; best = { i: i, col: col }; }
        }
      });
      if (best && bestSc > 2) {
        const playedId = p.hand[best.i];
        playBird(seat, best.i, best.col);
        log((local ? p.name : '电脑') + '打出「' + BIRD_MAP[playedId].cn + '」');
      } else {
        // 2) 优先 2 换 1 补足手牌所需食物（不消耗行动）
        const want = {};
        p.hand.forEach(id => BIRD_MAP[id].cost.forEach(c => {
          if (c !== 'any' && (p.food[c] || 0) === 0) want[c] = (want[c] || 0) + 1;
        }));
        const wKeys = Object.keys(want).sort((a, b) => want[b] - want[a]);
        if (wKeys.length && canSwapFood(p)) swapFood(p, wKeys[0]);
        // 3) 从喂食器选最需要的食物；缺鸟则从供应区抽；否则下蛋
        const needFood = wKeys.length > 0;
        if (needFood || p.actionsUsed === 0) {
          const pick = state.feeder.slice().sort((a, b) => (want[b] || 0) - (want[a] || 0))[0];
          actFood(seat, pick);
        } else if (p.hand.length < 3) {
          const trayPick = state.tray.slice().sort((a, b) => BIRD_MAP[b].pts - BIRD_MAP[a].pts)[0];
          actDraw(seat, trayPick || true);
        } else {
          actEgg(seat);
        }
      }
      endAction();
      render(); netEmit();
      if (local && local.aiSeats && local.aiSeats[state.turn] && state.phase !== 'over') later(() => aiTurn(state.turn), 420);
      else if (!net && !local && state.turn === 1 && state.phase !== 'over') later(aiTurn, 420);
    }

    /* ---------- SVG 渲染 ---------- */
    function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
    function birdKind(b) {
      const s = b.cn + b.name;
      if (/鸮|雕|鹰|隼|鹫|渡鸦/.test(s)) return 'raptor';
      if (/鹭|鹤|鹮|鹳|秧鸡/.test(s)) return 'wader';
      if (/鸭|鹅|天鹅|鹈鹕|鸥|燕鸥|鸬鹚|潜鸭/.test(s)) return 'water';
      if (/蜂鸟/.test(s)) return 'hummer';
      if (/火鸡|雉|鹌鹑/.test(s)) return 'game';
      return 'song';
    }
    function birdPalette(b) {
      const base = b.hab === 0 ? 138 : (b.hab === 1 ? 38 : 202);
      const hue = base + ((parseInt(b.id.slice(1), 10) * 37) % 52 - 26);
      return {
        main: 'hsl(' + hue + ',58%,42%)',
        light: 'hsl(' + hue + ',72%,62%)',
        dark: 'hsl(' + hue + ',54%,28%)',
        bg: 'hsl(' + hue + ',68%,94%)',
      };
    }
    function birdSVG(bird, size) {
      size = size || 52;
      const p = birdPalette(bird), kind = birdKind(bird);
      const scene = bird.hab === 0
        ? '<path d="M8,61 Q20,49 32,61 M46,62 Q60,48 72,62" fill="none" stroke="' + p.main + '" stroke-opacity=".24" stroke-width="3"/>'
        : bird.hab === 1
          ? '<path d="M12,66 L16,53 L20,66 M56,66 L60,51 L64,66 M44,66 L47,57 L50,66" fill="none" stroke="' + p.main + '" stroke-opacity=".28" stroke-width="2.5"/>'
          : '<path d="M8,62 Q20,58 32,62 T56,62 T72,62 M10,69 Q22,65 34,69 T58,69 T70,69" fill="none" stroke="' + p.main + '" stroke-opacity=".3" stroke-width="2"/>';
      let body = '';
      if (kind === 'raptor') {
        body = '<path d="M12,44 Q28,24 46,36 L70,22 Q60,46 46,49 Q28,60 12,44 Z" fill="' + p.dark + '"/>' +
          '<ellipse cx="40" cy="46" rx="14" ry="12" fill="' + p.main + '"/>' +
          '<circle cx="50" cy="34" r="8" fill="' + p.main + '"/>' +
          '<path d="M56,33 L65,37 L56,40 Z" fill="#f59f00"/>' +
          '<circle cx="52" cy="32" r="2.1" fill="#fff"/><circle cx="52.5" cy="32" r="1" fill="#1e293b"/>' +
          '<path d="M36,57 L34,66 M44,57 L46,66" stroke="#d97706" stroke-width="2.5" stroke-linecap="round"/>';
      } else if (kind === 'wader') {
        body = '<path d="M25,58 L23,72 M34,58 L36,72" stroke="#d97706" stroke-width="2.5" stroke-linecap="round"/>' +
          '<ellipse cx="31" cy="49" rx="16" ry="10" fill="' + p.main + '"/>' +
          '<path d="M39,47 Q44,33 50,27" fill="none" stroke="' + p.main + '" stroke-width="7" stroke-linecap="round"/>' +
          '<circle cx="51" cy="25" r="6" fill="' + p.main + '"/>' +
          '<path d="M56,25 L71,29 L56,30 Z" fill="#eab308"/>' +
          '<circle cx="53" cy="23.5" r="1.5" fill="#fff"/><circle cx="53.5" cy="23.5" r=".8" fill="#1e293b"/>';
      } else if (kind === 'water') {
        body = '<ellipse cx="37" cy="48" rx="18" ry="11" fill="' + p.main + '"/>' +
          '<path d="M19,48 Q30,37 45,44 Q34,55 19,48 Z" fill="' + p.light + '"/>' +
          '<path d="M45,42 Q50,30 56,31" fill="none" stroke="' + p.main + '" stroke-width="8" stroke-linecap="round"/>' +
          '<circle cx="56" cy="30" r="6.5" fill="' + p.main + '"/>' +
          '<path d="M61,30 Q69,29 69,33 Q63,36 61,33 Z" fill="#f59f00"/>' +
          '<circle cx="58" cy="28.5" r="1.5" fill="#fff"/><circle cx="58.5" cy="28.5" r=".8" fill="#1e293b"/>' +
          '<path d="M14,62 Q30,58 46,62 T70,62" fill="none" stroke="#38bdf8" stroke-width="2" stroke-opacity=".7"/>';
      } else if (kind === 'hummer') {
        body = '<ellipse cx="36" cy="44" rx="11" ry="8" fill="' + p.main + '"/>' +
          '<path d="M34,42 Q19,20 9,29 Q22,40 34,44 Z" fill="' + p.light + '" opacity=".82"/>' +
          '<path d="M38,42 Q52,20 63,27 Q50,40 38,44 Z" fill="' + p.light + '" opacity=".82"/>' +
          '<circle cx="46" cy="40" r="5.5" fill="' + p.main + '"/>' +
          '<path d="M51,40 L70,42 L51,42 Z" fill="#475569"/>' +
          '<circle cx="48" cy="38.5" r="1.3" fill="#fff"/>';
      } else if (kind === 'game') {
        body = '<path d="M14,32 Q22,40 28,48 L9,52 Z" fill="' + p.dark + '"/>' +
          '<ellipse cx="38" cy="48" rx="17" ry="13" fill="' + p.main + '"/>' +
          '<path d="M24,48 Q36,39 48,47 Q36,56 24,48 Z" fill="' + p.light + '" opacity=".85"/>' +
          '<circle cx="52" cy="35" r="7" fill="' + p.main + '"/>' +
          '<path d="M58,35 L65,38 L58,40 Z" fill="#f59f00"/>' +
          '<circle cx="54" cy="33" r="1.5" fill="#fff"/>' +
          '<path d="M34,60 L32,69 M42,60 L44,69" stroke="#d97706" stroke-width="2.5" stroke-linecap="round"/>';
      } else {
        body = '<path d="M14,51 Q27,56 35,50 L14,42 Z" fill="' + p.dark + '"/>' +
          '<ellipse cx="38" cy="46" rx="15" ry="11" fill="' + p.main + '"/>' +
          '<path d="M25,46 Q36,33 49,44 Q38,53 25,46 Z" fill="' + p.light + '" opacity=".92"/>' +
          '<circle cx="50" cy="36" r="7" fill="' + p.main + '"/>' +
          '<path d="M56,35 L65,37 L56,39 Z" fill="#f59f00"/>' +
          '<circle cx="52" cy="34" r="1.6" fill="#fff"/><circle cx="52.5" cy="34" r=".8" fill="#1e293b"/>' +
          '<path d="M35,56 L33,65 M42,56 L44,65" stroke="#d97706" stroke-width="2.2" stroke-linecap="round"/>';
      }
      return '<svg viewBox="0 0 80 80" width="' + size + '" height="' + size + '" class="ws-bird-svg">' +
        '<circle cx="40" cy="40" r="37" fill="' + p.bg + '" stroke="' + p.main + '" stroke-width="1.5"/>' +
        scene + body +
        '<ellipse cx="32" cy="39" rx="6" ry="2.5" fill="#fff" opacity=".18"/>' +
        '</svg>';
    }
    /* 卡牌插画：优先使用外链鸟类照片（iNaturalist），加载失败自动回退到内置 SVG 插画 */
    function birdArt(b, size, large) {
      const m = BIRD_IMG[b.id];
      const fallback = '<span class="ws-art-fallback">' + birdSVG(b, size) + '</span>';
      if (!m) return fallback;
      const src = (large && m.m) ? m.m : m.s;
      return '<span class="ws-art-wrap" style="width:' + size + 'px;height:' + size + 'px">' +
        '<img class="ws-bird-img" src="' + esc(src) + '" alt="' + esc(b.cn) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer"' +
        ' onerror="this.style.display=\'none\';this.parentNode.classList.add(\'img-failed\')">' +
        fallback + '</span>';
    }
    function foodIcons(cost) {
      return (cost || []).map(c => c === 'any' ? '<span class="ws-food ws-any" title="任意食物">✦</span>'
        : '<span class="ws-food" style="--fc:' + FOOD_MAP[c].color + '" title="' + FOOD_MAP[c].name + '">' + FOOD_MAP[c].icon + '</span>').join('');
    }
    function birdCard(b, opts) {
      opts = opts || {};
      const slot = opts.slot;
      const eggRow = slot ? '<div class="ws-eggdots">' + Array.from({ length: b.limit }, (_, i) =>
        '<span class="ws-eggdot ' + (i < (slot.eggs || 0) ? 'on' : '') + '">●</span>').join('') + '</div>' : '';
      const cached = slot && slot.cached ? '<span class="ws-cache">📦' + slot.cached + '</span>' : '';
      return '<div class="ws-bird-card ws-hab-' + b.hab + ' ' + (opts.cls || '') + '" data-bird-info="' + b.id + '"' +
        (opts.setupBird != null ? ' data-setup-bird="' + opts.setupBird + '"' : '') +
        ' title="点击查看鸟类技能">' +
        '<div class="ws-bc-top"><span class="ws-bc-pts">' + b.pts + '</span>' +
          '<span class="ws-bc-ab">' + (b.play ? '<i class="ws-ab-play" title="打出时能力">✨</i>' : '') +
            (b.brown ? '<i class="ws-ab-brown" title="启动时能力">🔥</i>' : '') + '</span>' +
          '<span class="ws-bc-food">' + foodIcons(b.cost) + '</span></div>' +
        '<div class="ws-bc-art">' + birdArt(b, opts.small ? 46 : 60) +
          '<button class="ws-bc-info" data-info="' + b.id + '" title="查看技能">ℹ</button></div>' +
        '<div class="ws-bc-name">' + esc(b.cn) + '</div>' +
        '<div class="ws-bc-meta">' + (NESTS[b.nest] || '') + ' · 🥚' + b.limit + ' · ' + b.wing + 'cm</div>' +
        eggRow + cached +
        (opts.playable ? '<button class="btn btn-primary btn-sm ws-bc-play" data-bird="' + b.id + '">打出</button>' : '') +
        (opts.setupBird != null ? '<span class="ws-setup-flag">' + (opts.kept ? '✅ 保留' : '＋ 点击保留') + '</span>' : '') +
        '</div>';
    }
    function openBirdDetail(bid) {
      const b = BIRD_MAP[bid];
      if (!b) return;
      const pw = powerTexts(b);
      const mask = document.createElement('div');
      mask.className = 'modal-mask ws-bird-detail-mask';
      mask.innerHTML =
        '<div class="ws-bird-detail">' +
          '<button class="modal-close ws-bd-close">×</button>' +
          '<div class="ws-bd-head ws-hab-' + b.hab + '">' +
            '<div class="ws-bd-art">' + birdArt(b, 108, true) + '</div>' +
            '<div class="ws-bd-title"><span class="ws-bd-hab">' + HABS[b.hab].icon + ' ' + HABS[b.hab].name + '</span>' +
              '<h3>' + esc(b.cn) + '</h3><div class="ws-bd-score">' + b.pts + ' 分</div></div>' +
          '</div>' +
          '<div class="ws-bd-stats">' +
            '<div><small>食物成本</small><b>' + foodIcons(b.cost) + ' ' + esc(costText(b.cost)) + '</b></div>' +
            '<div><small>巢型</small><b>' + (NESTS[b.nest] || '') + '</b></div>' +
            '<div><small>蛋上限</small><b>' + b.limit + '</b></div>' +
            '<div><small>翼展</small><b>' + b.wing + ' cm</b></div>' +
            '<div><small>体重</small><b>' + b.mass + ' g</b></div>' +
          '</div>' +
          '<div class="ws-bd-powers">' +
            '<div class="ws-bd-power ws-bd-p-white"><b>✨ 打出时能力（白色）</b><p>' + esc(pw.play || '无特殊打出能力') + '</p></div>' +
            '<div class="ws-bd-power ws-bd-p-brown"><b>🔥 启动时能力（棕色）</b><p>' + esc(pw.brown || '无特殊启动能力') + '</p></div>' +
          '</div>' +
          '<p class="ws-bd-credit">🖼 卡面图片：iNaturalist · ' + esc((BIRD_IMG[b.id] || {}).a || '') + '</p>' +
          '<p class="ws-bd-tip">打出时需放在 ' + HABS[b.hab].name + ' 的空格，并支付食物与蛋（各列蛋成本 0/1/1/2/2）；任意 2 枚食物可抵 1 枚指定食物。</p>' +
          '<div class="form-foot" style="justify-content:flex-end"><button class="btn btn-primary ws-bd-ok">知道了</button></div>' +
        '</div>';
      document.body.appendChild(mask);
      const done = () => mask.remove();
      mask.querySelector('.ws-bd-close').onclick = done;
      mask.querySelector('.ws-bd-ok').onclick = done;
      mask.onclick = e => { if (e.target === mask) done(); };
    }

    function render() {
      if (!mount) return;
      if (!state) { mount.innerHTML = '<div class="net-wait">⏳ 等待房主开始对局…</div>'; return; }
      const me = local ? state.players[state.turn] : state.players[myIdx];
      const opp = local ? state.players[(state.turn + 1) % state.players.length] : state.players[oppIdx];
      const goal = GOALS.find(g => g.key === state.goalOrder[state.round - 1]) || GOALS[0];
      const limit = ROUND_ACTIONS[state.round - 1];

      // 喂食器（获取食物阶段可点选具体骰子）
      const feederHtml = state.feeder.map((k, i) =>
        state.phase === 'choose_food' && myTurnLocal()
          ? '<button class="ws-die ws-die-pick" data-feedidx="' + i + '" title="取走 ' + FOOD_MAP[k].name + '">' + FOOD_MAP[k].icon + '</button>'
          : '<span class="ws-die" title="' + FOOD_MAP[k].name + '">' + FOOD_MAP[k].icon + '</span>').join('');
      // 供应区（抽牌阶段可点选具体鸟卡）
      const trayHtml = state.tray.map(id =>
        '<div class="ws-tray-item' + (state.phase === 'choose_draw' && myTurnLocal() ? ' ws-tray-pick' : '') + '"' +
        (state.phase === 'choose_draw' && myTurnLocal() ? ' data-tray="' + id + '"' : '') + '>' +
        birdCard(BIRD_MAP[id], { small: true }) + '</div>').join('');
      // 对手保护区完整盘面（鸟卡 / 蛋 / 食物 / 奖励卡全部公开可见）
      const oppRowsHtml = HABS.map((h, hi) => {
        const row = opp.rows[hi];
        const cells = row.map((slot, ci) => slot
          ? '<div class="ws-opp-cell ws-opp-filled" title="' + esc(BIRD_MAP[slot.id].cn) + ' · 蛋 ' + (slot.eggs || 0) + '">' +
              birdArt(BIRD_MAP[slot.id], 32) + '<i class="ws-opp-eggs">' + (slot.eggs || 0) + '</i></div>'
          : '<div class="ws-opp-cell ws-opp-empty"><span>' + (EGG_COST[ci] ? '蛋×' + EGG_COST[ci] : '免费') + '</span></div>').join('');
        return '<div class="ws-opp-row"><div class="ws-opp-habname">' + h.icon + ' ' + h.name + '</div>' +
          '<div class="ws-opp-cells">' + cells + '</div></div>';
      }).join('');
      const oppFoodChips = FOODS.map(f => '<span class="ws-food-chip" style="--fc:' + f.color + '">' + f.icon + ' <b>' + (opp.food[f.key] || 0) + '</b></span>').join('');

      // 三行栖息地
      const rowsHtml = HABS.map((h, hi) => {
        const row = me.rows[hi];
        const cells = row.map((slot, ci) => {
          const eggCost = EGG_COST[ci];
          if (slot) return '<div class="ws-cell ws-filled">' + birdCard(BIRD_MAP[slot.id], { slot: slot, small: true }) + '</div>';
          const playable = state.phase === 'play_bird' && myTurnLocal() && me.hand.some(bid => {
            const b = BIRD_MAP[bid]; return b.hab === hi && canPlayBird(me, b, ci);
          });
          return '<div class="ws-cell ' + (playable ? 'ws-cell-target' : '') + '">' +
            '<div class="ws-cell-hint">' + (eggCost ? '🥚×' + eggCost : '免费') + '</div>' +
            (playable ? '<button class="ws-col-btn" data-hab="' + hi + '" data-col="' + ci + '">放这里</button>' : '') +
            '</div>';
        }).join('');
        const clickable = state.phase === 'action' && myTurnLocal();
        const cubeOn = state.cube === hi;
        return '<div class="ws-hab-row ws-row-action' + (clickable ? ' ws-row-clickable' : '') + (cubeOn ? ' ws-row-cube-on' : '') + '"' +
          (clickable ? ' data-row-action="' + hi + '" title="点击执行「' + h.act + '」行动"' : '') + '>' +
          '<div class="ws-hab-label"><span class="ws-action-cube' + (cubeOn ? ' on' : '') + '" title="行动方块">■</span>' +
          '<span>' + h.icon + '</span><b>' + h.name + '</b>' +
          '<small>' + h.act + ' ' + h.slots[row.filter(Boolean).length] + '</small></div>' +
          '<div class="ws-hab-cells">' + cells + '</div></div>';
      }).join('');

      // 开局设置：可点击鸟牌勾选保留、点击食物勾选弃置
      const isSetupTurn = state.phase === 'setup' && myTurnLocal() && !me.bonus;
      // 手牌
      const handHtml = me.hand.map((id, i) => {
        const b = BIRD_MAP[id];
        const affordable = canPayFood(me, b.cost);
        const kept = me.setupKeep.indexOf(i) >= 0;
        return '<div class="ws-hand-item">' + birdCard(b, {
          small: true,
          cls: isSetupTurn ? (kept ? 'ws-setup-kept' : 'ws-setup-unkept') : (affordable ? '' : 'ws-dim'),
          setupBird: isSetupTurn ? i : null,
          kept: kept,
        }) +
          (state.phase === 'play_bird' && myTurnLocal() && affordable
            ? '<div class="ws-hand-acts">' + [0, 1, 2, 3, 4].filter(col => canPlayBird(me, b, col)).map(col =>
              '<button class="btn btn-ghost btn-sm" data-hand="' + i + '" data-col="' + col + '" data-confirm="确定把这只鸟放到该栖息地吗？将支付食物与蛋并触发打出能力。">' + HABS[b.hab].icon + ' 第' + (col + 1) + '格</button>').join('') + '</div>'
            : '') + '</div>';
      }).join('');

      // 操作区
      let actionHtml = '';
      if (state.phase === 'setup') {
        if (isSetupTurn) {
          const keep = me.setupKeep.length, disc = me.setupDiscard.length, valid = setupValid(me);
          actionHtml = '<div class="ws-pick-box ws-setup-box">' +
            '<b>🪺 ' + esc(me.name) + ' · 开局设置</b>' +
            '<p>初始获得 <b>5 张随机鸟牌</b>、<b>5 种食物各 1 枚</b>、<b>2 张奖励卡</b>。每保留 1 张鸟牌，就必须弃掉 1 枚食物（保留越多，开局食物越少），并从 2 张奖励卡中选 1 张保留。</p>' +
            '<div class="ws-setup-stat">保留鸟牌 <b>' + keep + '</b> 张 · 弃置食物 <b>' + disc + '</b> 枚 · ' +
              (keep === disc ? (valid ? '✅ 条件符合，可确认开局' : '👉 请再选择 1 张奖励卡') : '⚠️ 弃置食物须与保留鸟牌等量') + '</div>' +
            '<div class="ws-setup-bonus"><b>🎁 奖励卡（二选一）</b><div class="ws-bonus-opts">' +
              me.bonusChoices.map(k => {
                const bo = BONUSES.find(x => x.key === k);
                return '<button class="ws-bonus-card ' + (me.setupBonus === k ? 'sel' : '') + '" data-bonus="' + k + '">' +
                  '<strong>' + esc(bo.name) + '</strong><small>' + esc(bo.desc) + '</small></button>';
              }).join('') + '</div></div>' +
            '<div class="ws-setup-btns"><button class="btn btn-ghost btn-sm" data-act="setup-auto">✨ 一键推荐配置</button>' +
              '<button class="btn btn-primary btn-sm" data-act="setup-confirm"' + (valid ? '' : ' disabled') + '>✅ 确认开局</button></div>' +
          '</div>';
        } else {
          actionHtml = '<div class="ws-pick-box">⏳ 等待 ' + esc(opp.name) + ' 完成开局设置…</div>';
        }
      } else if (state.phase === 'bonus') {
        if (myTurnLocal() && !me.bonus) {
          actionHtml = '<div class="ws-pick-box"><b>🎁 ' + esc(me.name) + ' 请选择本局奖励卡（二选一）</b><div class="ws-bonus-opts">' +
            me.bonusChoices.map(k => {
              const bo = BONUSES.find(x => x.key === k);
              return '<button class="btn btn-ghost" data-bonus="' + k + '" data-confirm="确定选择这张奖励卡吗？选定后本局不可更改。">' + bo.name + '：' + bo.desc + '</button>';
            }).join('') + '</div></div>';
        } else actionHtml = '<div class="ws-pick-box">等待 ' + esc(opp.name) + ' 选择奖励卡…</div>';
      } else if (state.phase === 'over') {
        const bd = (p) => {
          const b = p.breakdown || {};
          return esc(p.name) + ' ' + p.score + ' 分（鸟 ' + (b.birdPts || 0) + ' · 回合目标 ' + (b.goalPts || 0) +
            ' · 奖励卡 ' + (b.bonusPts || 0) + ' · 蛋 ' + (b.eggPts || 0) + ' · 食物 ' + (b.foodPts || 0) +
            ' · 缓存/塞牌 ' + (b.cachePts || 0) + '）';
        };
        if (local) {
          const ranked = state.players.slice().sort((a, b) => b.score - a.score || foodTotal(b.food) - foodTotal(a.food));
          actionHtml = '<div class="ws-pick-box">🏁 对局结束 · 🏆 ' + esc(ranked[0].name) + ' 获胜<div class="ws-final-bd">' +
            ranked.map(p => '<div>' + bd(p) + '</div>').join('') + '</div></div>';
        } else {
          actionHtml = '<div class="ws-pick-box">🏁 对局结束 · ' + esc(me.name) + ' ' + me.score + ' : ' + opp.score + ' ' + esc(opp.name) +
            '<div class="ws-final-bd"><div>' + bd(me) + '</div><div>' + bd(opp) + '</div></div></div>';
        }
      } else {
        const myTurn = myTurnLocal();
        if (myTurn && state.phase === 'play_bird') {
          actionHtml = '<span class="ws-tip">点手牌下方的「打出」，或点栖息地空位放置</span>' +
            '<button class="btn btn-ghost" data-act="cancel-play">取消</button>';
        } else if (myTurn && state.phase === 'choose_food') {
          actionHtml = '<span class="ws-tip">🎲 点击上方喂食器中的 1 枚食物取走，森林棕色能力将额外取食</span>' +
            '<button class="btn btn-ghost" data-act="cancel-play">取消</button>';
        } else if (myTurn && state.phase === 'choose_draw') {
          actionHtml = '<span class="ws-tip">🃏 点击上方供应区中的 1 张鸟牌，或点下方「从牌库盲抽」</span>' +
            '<button class="btn btn-ghost" data-act="draw" data-from="deck">📚 从牌库盲抽</button>' +
            '<button class="btn btn-ghost" data-act="cancel-play">取消</button>';
        } else if (myTurn && state.phase === 'swap') {
          actionHtml = '<b>🔄 2 换 1：选择要换取的 1 枚食物（不消耗行动）</b><div class="ws-swap-opts">' +
            FOODS.map(f => '<button class="btn btn-ghost btn-sm" data-swap="' + f.key + '">' + f.icon + ' ' + f.name + '</button>').join('') +
            '</div><button class="btn btn-ghost btn-sm" data-act="cancel-play">取消</button>';
        } else if (myTurn) {
          actionHtml =
            '<button class="btn btn-primary" data-act="play">🐦 打出鸟卡</button>' +
            '<button class="btn btn-ghost" data-act="food">🌾 获取食物</button>' +
            '<button class="btn btn-ghost" data-act="egg" data-confirm="确定执行「下蛋」吗？将消耗本回合 1 次行动。">🥚 下蛋</button>' +
            '<button class="btn btn-ghost" data-act="draw">🃏 抽鸟牌</button>' +
            (canSwapFood(me) ? '<button class="btn btn-ghost" data-act="swap">🔄 2 换 1 食物</button>' : '');
        } else {
          actionHtml = '<span class="ws-tip">' +
            (online ? '⏳ 等待 ' + esc(me.name) + ' 行动…'
              : (local && handoverBusy ? '🔄 正在交接设备，请下一位玩家接手…' : '⏳ 等待 ' + esc(opp.name) + ' 行动…')) +
            '</span>';
        }
        actionHtml += '<span class="ws-tip">本回合剩余 ' + Math.max(0, limit - me.actionsUsed) + ' 次行动</span>';
      }

      const foodBar = FOODS.map(f => {
        const discarded = me.setupDiscard.indexOf(f.key) >= 0;
        if (isSetupTurn) {
          return '<button class="ws-food-chip ws-food-drop ' + (discarded ? 'dropped' : '') + '" data-setup-food="' + f.key + '"' +
            ' title="点击' + (discarded ? '取消弃置' : '弃置') + ' ' + f.name + '">' +
            f.icon + ' <b>' + (me.food[f.key] || 0) + '</b></button>';
        }
        return '<span class="ws-food-chip" style="--fc:' + f.color + '" title="' + f.name + '">' +
          f.icon + ' <b>' + (me.food[f.key] || 0) + '</b></span>';
      }).join('');
      const oppFood = FOODS.map(f => (opp.food[f.key] || 0) ? f.icon + (opp.food[f.key]) : '').filter(Boolean).join(' ');
      const localPlayersHtml = local
        ? '<div class="gu-players">' + state.players.map((p, i) =>
            '<div class="gu-player-chip ' + (i === state.turn ? 'cur' : '') + '" style="--gu-c:' + GameUI.COLORS[i] + '">' +
              '<span class="gu-dot"></span>' + esc(p.name) +
              '<small>' + p.score + ' 分 · 🐦' + allBirds(p).length + ' 🥚' + totalEggs(p) +
              ' · 剩 ' + Math.max(0, limit - p.actionsUsed) + ' 步</small>' +
            '</div>').join('') + '</div>'
        : '';
      const scorebarHtml = local
        ? localPlayersHtml
        : '<div class="ws-scorebar">' +
            '<div class="ws-side"><span>🟢 ' + esc(state.players[0].name) + '</span><b>' + state.players[0].score + '</b>' +
              '<small>🐦' + allBirds(state.players[0]).length + ' 🥚' + totalEggs(state.players[0]) + '</small></div>' +
            '<div class="ws-mid">R' + state.round + '/4 · ' + limit + '步</div>' +
            '<div class="ws-side"><span>🔵 ' + esc(state.players[1].name) + '</span><b>' + state.players[1].score + '</b>' +
              '<small>🐦' + allBirds(state.players[1]).length + ' 🥚' + totalEggs(state.players[1]) + '</small></div>' +
          '</div>';
      const oppRowHtml = '<div class="ws-opp-board">' +
        '<div class="ws-board-title">🔭 ' + esc(opp.name) + ' 的保护区 · ' + opp.score + ' 分 · 手牌 ' + opp.hand.length + ' 张 · 奖励卡『' +
          esc((BONUSES.find(b => b.key === opp.bonus) || {}).name || '未选') + '』</div>' +
        '<div class="ws-opp-foodline"><span class="ws-opp-foodlabel">食物</span>' + oppFoodChips + '</div>' +
        '<div class="ws-opp-rows">' + oppRowsHtml + '</div>' +
      '</div>';
      const foodTitle = isSetupTurn
        ? '🖐️ 点击鸟牌选择保留 · 点击食物选择弃置（弃食数 = 留鸟数）　' + foodBar
        : '🖐️ 手牌（' + me.hand.length + '）· 食物：' + foodBar + (local ? '' : ' · 对手食物 ' + oppFood);

      // 四轮目标计分板：开局即公布全部 4 轮目标；已结算轮次显示各玩家得分，当前轮显示实时达成值
      const goalBoardHtml = '<div class="ws-goal-board">' + state.goalOrder.map((gk, gi) => {
        const gg = GOALS.find(x => x.key === gk) || { name: gk, desc: '' };
        const past = state.phase === 'over' || state.round > gi + 1;
        const cur = state.phase !== 'over' && state.round === gi + 1;
        const vals = state.players.map(p => {
          const rec = (p.goalScores || []).filter(x => x.key === gk);
          const last = rec.length ? rec[rec.length - 1] : null;
          const v = goalValue(p, gk);
          return '<span class="ws-gb-pl' + (past && last && last.pts > 0 ? ' scored' : '') + '">' +
            esc(p.name) + (past && last ? ' +' + last.pts + '分（达成' + last.value + '）' : ' · 达成 ' + v) + '</span>';
        }).join('');
        return '<div class="ws-gb-item' + (cur ? ' cur' : '') + (past ? ' done' : '') + '" title="' + esc(gg.desc || '') + '">' +
          '<div class="ws-gb-head"><span class="ws-gb-round">R' + (gi + 1) + '</span><b>' + esc(gg.name) + '</b>' +
          (past ? '<i class="ws-gb-tag done">已结算</i>' : cur ? '<i class="ws-gb-tag cur">本轮</i>' : '<i class="ws-gb-tag">待进行</i>') + '</div>' +
          '<div class="ws-gb-vals">' + vals + '</div></div>';
      }).join('') + '</div>';
      const content = mount.querySelector('.ws-root-content') || (() => {
        mount.innerHTML = '<div class="ws-root-content"></div>';
        return mount.querySelector('.ws-root-content');
      })();
      content.innerHTML =
        '<div class="ws-game">' +
          scorebarHtml +
          oppRowHtml +
          '<div class="ws-goal">🎯 第 ' + state.round + '/4 回合 · 本轮目标：<b>' + goal.name + '</b> · ' + goal.desc + '（每人 ' + limit + ' 次行动）</div>' +
          goalBoardHtml +
          '<div class="ws-public">' +
            '<div class="ws-feeder"><div class="ws-pub-title">🎲 喂食器（' + state.feeder.length + ' 骰）</div><div class="ws-dice">' + feederHtml + '</div></div>' +
            '<div class="ws-tray"><div class="ws-pub-title">🃏 鸟类供应区（牌库 ' + state.deck.length + '）</div><div class="ws-tray-cards">' + trayHtml + '</div></div>' +
          '</div>' +
          '<div class="ws-my-board"><div class="ws-board-title">🏡 ' + esc(me.name) + ' 的保护区 · 奖励卡：' +
            esc((BONUSES.find(b => b.key === me.bonus) || {}).name || '未选') + '</div>' + rowsHtml + '</div>' +
          '<div class="ws-actionbar">' + actionHtml + '</div>' +
          '<div class="ws-hand"><div class="ws-pub-title">' + foodTitle + '</div><div class="ws-hand-cards">' + handHtml + '</div></div>' +
          '<div class="ws-log">' + state.log.slice(0, 4).map(l => '<div>' + esc(l) + '</div>').join('') + '</div>' +
        '</div>';
      bindEvents();
      updateActionBar();
    }

    /* ---------- 底部行动条（参考 game.hullqin.cn 的操作手感） ---------- */
    function updateActionBar() {
      if (!actionBar) return;
      const can = myTurnLocal();
      const ph = state ? state.phase : '';
      const me = state ? (local ? state.players[state.turn] : state.players[myIdx]) : null;
      const items = [];
      if (ph === 'setup') {
        items.push({ key: 'setup-auto', icon: '✨', label: '推荐配置', disabled: !can });
        items.push({ key: 'setup-confirm', icon: '✅', label: '确认开局', active: true, disabled: !can || !setupValid(me) });
      } else if (ph === 'bonus') {
        items.push({ key: 'bonus', icon: '🎁', label: '选择奖励卡', active: !me || !me.bonus, disabled: !can || (me && me.bonus) });
      } else if (ph === 'action') {
        items.push({ key: 'play', icon: '🐦', label: '打出鸟卡', active: true, disabled: !can });
        items.push({ key: 'food', icon: '🌾', label: '获取食物', disabled: !can });
        items.push({ key: 'egg', icon: '🥚', label: '下蛋', disabled: !can });
        items.push({ key: 'draw', icon: '🃏', label: '抽鸟牌', disabled: !can });
        items.push({ key: 'swap', icon: '🔄', label: '2 换 1', disabled: !can || !me || !canSwapFood(me) });
      } else if (['play_bird', 'choose_food', 'choose_draw', 'swap'].indexOf(ph) >= 0) {
        items.push({ key: 'cancel-play', icon: '❌', label: '取消', disabled: !can });
      }
      actionBar.update(items);
    }
    function onBarPick(key) {
      if (!myTurnLocal()) return;
      const me = local ? state.players[state.turn] : state.players[myIdx];
      if (key === 'cancel-play') { act('cancel-play'); return; }
      if (key === 'egg') { act('egg'); return; }
      if (key === 'setup-auto') { act('setup-auto'); return; }
      if (key === 'setup-confirm') { act('setup-confirm'); return; }
      if (key === 'bonus') {
        if (!me.bonusChoices || !me.bonusChoices.length) return;
        if (me.bonusChoices.length === 1) { act('bonus', { key: me.bonusChoices[0] }); return; }
        GameUI.choose({
          title: '🎁 选择本局奖励卡',
          desc: '二选一，选定后本局不可更改',
          options: me.bonusChoices.map(k => {
            const bo = BONUSES.find(x => x.key === k) || {};
            return { key: k, label: bo.name, sub: bo.desc };
          }),
        }).then(k => { if (k) act('bonus', { key: k }); });
      } else if (key === 'play') {
        const opts = [];
        me.hand.forEach((bid, i) => {
          const b = BIRD_MAP[bid];
          for (let col = 0; col < 5; col++) {
            if (!canPlayBird(me, b, col)) continue;
            opts.push({ key: i + ':' + col, label: b.cn + ' → ' + HABS[b.hab].icon + ' 第 ' + (col + 1) + ' 格',
              sub: '+' + b.pts + ' 分 · ' + (EGG_COST[col] ? '需 🥚×' + EGG_COST[col] : '免费') + ' · ' + foodIcons(b.cost),
              html: foodIcons(b.cost) });
          }
        });
        if (!opts.length) { showToast('当前没有可打出的鸟卡，可先获取食物或下蛋'); return; }
        GameUI.choose({
          title: '🐦 打出鸟卡',
          desc: '选择一只鸟与放置格（共 ' + opts.length + ' 种可选）',
          options: opts.slice(0, 16),
        }).then(k => {
          if (!k) return;
          const parts = k.split(':').map(Number);
          act('play-bird', { hand: parts[0], col: parts[1] });
        });
      } else if (key === 'food') {
        const dice = {};
        state.feeder.forEach(k => { dice[k] = (dice[k] || 0) + 1; });
        const opts = Object.keys(dice).map(k => ({
          key: k, label: FOOD_MAP[k].icon + ' ' + FOOD_MAP[k].name,
          sub: '喂食器中有 ' + dice[k] + ' 枚 · 森林棕色能力会额外取食',
        }));
        if (!opts.length) { act('food-pick', { key: null }); return; }
        GameUI.choose({ title: '🌾 获取食物', desc: '从喂食器自选 1 枚食物', options: opts })
          .then(k => { if (k) act('food-pick', { key: k }); });
      } else if (key === 'draw') {
        const opts = state.tray.map(id => {
          const b = BIRD_MAP[id];
          return { key: id, label: '🃏 ' + b.cn, sub: '+' + b.pts + ' 分 · ' + HABS[b.hab].name + ' · 供应区' };
        });
        opts.push({ key: '__deck', label: '📚 从牌库盲抽', sub: '不公开抽到的鸟牌' });
        GameUI.choose({ title: '🃏 抽鸟牌', desc: '从供应区选 1 张或直接盲抽（手牌上限 7）', options: opts })
          .then(k => { if (k) act('draw-pick', { from: k === '__deck' ? true : k }); });
      } else if (key === 'swap') {
        GameUI.choose({
          title: '🔄 2 换 1 食物',
          desc: '消耗任意 2 枚食物换取 1 枚指定食物（不消耗行动）',
          options: FOODS.map(f => ({ key: f.key, label: f.icon + ' ' + f.name, sub: '换取 1 枚' + f.name })),
        }).then(k => { if (k) act('swap-pick', { key: k }); });
      }
    }

    function act(t, data) {
      if (!state || ended || !myTurnLocal()) return false;
      data = data || {};
      if (spectator) return false;
      if (isGuest) { net.onCommand(t, data); return true; }
      return execAct(t, data);
    }
    function execAct(t, data) {
      const pi = curIdx();
      if (state.phase === 'setup') {
        const ok = setupAction(pi, t, data);
        if (ok) { render(); netEmit(); }
        return ok;
      }
      let ok = false;
      if (t === 'bonus') ok = setupAction(pi, 'setup-bonus', data);
      else if (t === 'play') { state.phase = 'play_bird'; state.cube = null; ok = true; }
      else if (t === 'food') { state.phase = 'choose_food'; state.cube = 0; ok = true; }
      else if (t === 'draw') { state.phase = 'choose_draw'; state.cube = 2; ok = true; }
      else if (t === 'swap') { state.phase = 'swap'; ok = true; }
      else if (t === 'cancel-play') { state.phase = 'action'; state.cube = null; ok = true; }
      else if (t === 'play-bird' && (state.phase === 'play_bird' || state.phase === 'action')) ok = playBird(pi, data.hand, data.col);
      // 底部行动条会在一次弹窗后直接下发 pick 指令；房主在 action 阶段也要能原子执行，
      // 否则访客取食物/抽牌/换食因缺少阶段切换指令而被静默丢弃
      else if (t === 'food-pick' && (state.phase === 'choose_food' || state.phase === 'action')) {
        if (state.phase === 'action') { state.phase = 'choose_food'; state.cube = 0; }
        actFood(pi, data.key); ok = true;
      }
      else if (t === 'draw-pick' && (state.phase === 'choose_draw' || state.phase === 'action')) {
        if (state.phase === 'action') { state.phase = 'choose_draw'; state.cube = 2; }
        actDraw(pi, data.from || true); ok = true;
      }
      else if (t === 'swap-pick' && (state.phase === 'swap' || state.phase === 'action')) {
        ok = swapFood(state.players[pi], data.key); if (ok) state.phase = 'action';
      }
      else if (t === 'egg' && state.phase === 'action') { state.cube = 1; actEgg(pi); ok = true; }
      if (ok) {
        if (['play-bird', 'food-pick', 'draw-pick', 'egg'].indexOf(t) >= 0) {
          state.phase = 'action';
          endAction();
        }
        render(); netEmit();
        if (!net && !local && state.turn === 1 && state.phase !== 'over') later(aiTurn, 420);
      }
      return ok;
    }

    function bindEvents() {
      const content = mount.querySelector('.ws-root-content') || mount;
      // 点击 ℹ 或鸟牌本体查看技能详情；开局设置阶段点击手牌则切换保留
      content.querySelectorAll('[data-info]').forEach(el => {
        el.onclick = (e) => { e.stopPropagation(); openBirdDetail(el.getAttribute('data-info')); };
      });
      content.querySelectorAll('[data-bird-info]').forEach(el => {
        el.onclick = (e) => {
          if (e.target.closest('button')) return;
          if (el.hasAttribute('data-setup-bird')) act('setup-bird', { hand: +el.getAttribute('data-setup-bird') });
          else openBirdDetail(el.getAttribute('data-bird-info'));
        };
      });
      content.querySelectorAll('[data-setup-food]').forEach(el => {
        el.onclick = () => act('setup-food', { key: el.getAttribute('data-setup-food') });
      });
      content.querySelectorAll('[data-act]').forEach(el => {
        el.onclick = () => act(el.getAttribute('data-act'), { from: el.getAttribute('data-from') });
      });
      content.querySelectorAll('[data-bonus]').forEach(el => {
        el.onclick = () => act('bonus', { key: el.getAttribute('data-bonus') });
      });
      content.querySelectorAll('[data-feedidx]').forEach(el => {
        el.onclick = () => act('food-pick', { key: state.feeder[+el.getAttribute('data-feedidx')] });
      });
      content.querySelectorAll('[data-tray]').forEach(el => {
        el.onclick = () => act('draw-pick', { from: el.getAttribute('data-tray') });
      });
      content.querySelectorAll('[data-swap]').forEach(el => {
        el.onclick = () => act('swap-pick', { key: el.getAttribute('data-swap') });
      });
      content.querySelectorAll('[data-hand]').forEach(el => {
        el.onclick = () => act('play-bird', { hand: +el.getAttribute('data-hand'), col: +el.getAttribute('data-col') });
      });
      // 点击自己保护区的栖息地行 → 直接执行对应行动（森林=取食 / 草原=下蛋 / 湿地=抽牌），行动方块同步亮起
      content.querySelectorAll('[data-row-action]').forEach(el => {
        el.onclick = (e) => {
          if (e.target.closest('button')) return;
          const hi = +el.getAttribute('data-row-action');
          if (hi === 0) act('food');
          else if (hi === 1) act('egg');
          else if (hi === 2) act('draw');
        };
      });
      content.querySelectorAll('[data-col]').forEach(el => {
        if (!el.hasAttribute('data-hand')) el.onclick = () => {
          const hi = +el.getAttribute('data-hab'), ci = +el.getAttribute('data-col');
          const p = state.players[curIdx()];
          const idx = p.hand.findIndex(id => {
            const b = BIRD_MAP[id]; return b.hab === hi && canPlayBird(p, b, ci);
          });
          if (idx >= 0) act('play-bird', { hand: idx, col: ci });
        };
      });
    }

    function handleCommand(cmd) {
      if (!net || !isHost || !state || ended || !cmd) return;
      if (online) {
        if (cmd.seat !== state.turn) return;
        execAct(cmd.t, cmd);
        return;
      }
      if (state.phase === 'setup') {
        // 开局设置阶段访客独立配置自己的留鸟弃食，不依赖 state.turn
        if (!setupAction(1, cmd.t, cmd)) return;
        render(); netEmit();
        return;
      }
      if (state.turn !== 1) return;
      if (cmd.t === 'bonus') setupAction(1, 'setup-bonus', cmd);
      else if (cmd.t === 'play' && state.phase === 'action') state.phase = 'play_bird';
      else if (cmd.t === 'food' && state.phase === 'action') state.phase = 'choose_food';
      else if (cmd.t === 'draw' && state.phase === 'action') state.phase = 'choose_draw';
      else if (cmd.t === 'swap' && state.phase === 'action') state.phase = 'swap';
      else if (cmd.t === 'cancel-play') state.phase = 'action';
      else if (cmd.t === 'play-bird' && state.phase === 'play_bird') playBird(1, cmd.hand, cmd.col);
      else if (cmd.t === 'food-pick' && state.phase === 'choose_food') actFood(1, cmd.key);
      else if (cmd.t === 'draw-pick' && state.phase === 'choose_draw') actDraw(1, cmd.from || true);
      else if (cmd.t === 'swap-pick' && state.phase === 'swap') { swapFood(state.players[1], cmd.key); state.phase = 'action'; }
      else if (cmd.t === 'egg' && state.phase === 'action') actEgg(1);
      else return;
      if (['play-bird', 'food-pick', 'draw-pick', 'egg'].indexOf(cmd.t) >= 0) { state.phase = 'action'; endAction(); }
      render(); netEmit();
    }
    function applyState(raw) {
      if (!raw) return;
      state = importState(raw);
      render();
      if (state.ended && !ended) {
        ended = true;
        if (online) {
          const ranked = state.players.slice().sort((a, b) => b.score - a.score || foodTotal(b.food) - foodTotal(a.food));
          const me = state.players[myIdx] || state.players[0];
          later(() => onEnd({ win: ranked[0] === me, playerScore: me.score,
            aiScore: ranked[0] ? ranked[0].score : 0,
            scoreText: ranked.map(p => p.name + ' ' + p.score).join(' · '),
            playerName: me.name, round: state.round }), 300);
          return;
        }
        const me = state.players[myIdx], opp = state.players[oppIdx];
        const win = me.score !== opp.score ? me.score > opp.score : foodTotal(me.food) >= foodTotal(opp.food);
        later(() => onEnd({ win: win, playerScore: me.score, aiScore: opp.score, playerName: me.name, round: state.round }), 300);
      }
    }
    function start(el) {
      clearTimers(); ended = false; handoverBusy = false;
      mountWrap = el || mount;
      if (mountWrap) {
        mountWrap.innerHTML = '';
        const content = document.createElement('div');
        mountWrap.appendChild(content);
        mount = content;
        if (typeof GameUI !== 'undefined') actionBar = GameUI.actionBar(mountWrap, onBarPick);
      } else {
        mount = null;
        actionBar = null;
      }
      if (isGuest) { state = null; render(); return; }
      state = newState();
      log('保护区建成，开始开局设置：留鸟弃食 + 选奖励卡');
      render(); netEmit();
      if (local) localHandover('请完成开局设置：5 张鸟牌 / 5 种食物 / 2 张奖励卡');
      else if (!net && state.players[1].isAI) later(aiTurn, 400);
    }
    function destroy() {
      clearTimers();
      if (actionBar) { actionBar.destroy(); actionBar = null; }
      if (mountWrap) mountWrap.innerHTML = '';
    }

    return { start: start, destroy: destroy, applyState: applyState, handleCommand: handleCommand,
      act: act, getState: function () { return state; }, meta: { BIRDS: BIRDS, GOALS: GOALS, BONUSES: BONUSES } };
  }

  global.Wingspan = { createGame: createGame, meta: { BIRDS: BIRDS, GOALS: GOALS, BONUSES: BONUSES } };
  if (typeof module !== 'undefined' && module.exports) module.exports = { Wingspan: global.Wingspan };
})(typeof window !== 'undefined' ? window : globalThis);
