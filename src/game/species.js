// 鱼种数据：外形（几何）、花纹（贴图函数名）与玩法数值放在一起，加新鱼只改这里。
// profile: [u, 背高, 腹深, 半宽]，u 从吻端 0 到尾柄 1，单位为体长的比例。
const carp = [[0, .008, .008, .006], [.02, .028, .026, .02], [.08, .056, .05, .04], [.2, .094, .082, .064], [.38, .122, .108, .076], [.58, .108, .096, .064], [.78, .066, .058, .038], [.92, .042, .038, .018], [1, .044, .042, .009]];
const disc = [[0, .008, .008, .006], [.03, .035, .03, .02], [.1, .095, .08, .036], [.22, .165, .145, .052], [.42, .205, .19, .058], [.62, .175, .165, .046], [.8, .09, .088, .026], [.92, .038, .038, .013], [1, .042, .042, .008]];
const slim = [[0, .006, .006, .005], [.02, .02, .02, .014], [.1, .044, .048, .03], [.25, .066, .078, .042], [.45, .072, .09, .044], [.65, .058, .07, .034], [.85, .032, .036, .017], [1, .03, .03, .006]];

export const SPECIES = {
  silver: {
    zh: '银鲫', en: 'Silver Dace', profile: slim, pattern: 'silver', size: [.85, 1.15], count: 9,
    rarity: 0, weight: [.1, .5], pts: 10, metal: .55,
    fins: { tail: [.17, .55, .85, .45], dorsal: [.4, .58, .1, .5], anal: [.66, .84, .06, .4], pect: .1 },
  },
  clown: {
    zh: '小丑鱼', en: 'Clownfish', profile: carp.map(([u, a, b, w]) => [u, a * 1.22, b * 1.22, w * 1.15]), pattern: 'clown', size: [.8, 1.05], count: 7,
    rarity: 0, weight: [.1, .4], pts: 15, metal: .05,
    fins: { tail: [.17, .1, .8, .2], dorsal: [.26, .88, .085, .25], anal: [.62, .9, .085, .25], pect: .16 },
  },
  yellow: {
    zh: '黄金吊', en: 'Yellow Tang', profile: disc, pattern: 'yellow', size: [.95, 1.25], count: 5,
    rarity: 1, weight: [.4, 1.2], pts: 30, metal: .05,
    fins: { tail: [.15, .15, .6, .3], dorsal: [.24, .95, .11, .4], anal: [.42, .95, .1, .4], pect: .13 },
  },
  tang: {
    zh: '蓝吊', en: 'Blue Tang', profile: disc.map(([u, a, b, w]) => [u, a * .86, b * .86, w]), pattern: 'tang', size: [1, 1.35], count: 4,
    rarity: 1, weight: [.5, 1.6], pts: 40, metal: .1,
    fins: { tail: [.16, .25, .7, .25], dorsal: [.22, .95, .06, .3], anal: [.45, .95, .06, .3], pect: .13 },
  },
  koi: {
    zh: '锦鲤', en: 'Koi', profile: carp, pattern: 'koi', size: [1.7, 2.2], count: 4, tex: 1024,
    rarity: 2, weight: [2, 6], pts: 90, metal: .1,
    fins: { tail: [.2, .45, .75, .4], dorsal: [.34, .66, .1, .5], anal: [.7, .85, .08, .5], pect: .16 },
  },
  bass: {
    zh: '大口黑鲈', en: 'Largemouth Bass', profile: carp.map(([u, a, b, w]) => [u, a * 1.02, b * 1.08, w * 1.05]), pattern: 'bass', size: [1.8, 2.3], count: 3, tex: 1024,
    rarity: 2, weight: [2.5, 8], pts: 110, metal: .2,
    fins: { tail: [.17, .25, .85, .3], dorsal: [.3, .82, .095, .45], anal: [.68, .86, .08, .45], pect: .13 },
  },
  arowana: {
    zh: '过背金龙', en: 'Golden Arowana', pattern: 'arowana', size: [2.9, 3.3], count: 1, tex: 1024, scale: [21, 9],
    profile: [[0, .012, .008, .008], [.03, .026, .03, .018], [.1, .044, .062, .032], [.25, .062, .092, .044], [.5, .068, .1, .044], [.75, .06, .08, .032], [.92, .042, .044, .016], [1, .036, .036, .008]],
    rarity: 3, weight: [8, 20], pts: 400, metal: .75,
    fins: { tail: [.13, 0, .95, .1], dorsal: [.7, .97, .07, .5], anal: [.6, .97, .085, .45], pect: .2 },
  },
  shark: {
    zh: '黑鳍鲨王', en: 'Blacktip Shark King', pattern: 'shark', size: [3.7, 3.9], count: 0, tex: 1024, smooth: true, boss: true,
    profile: [[0, .006, .006, .01], [.03, .02, .014, .03], [.12, .046, .036, .056], [.3, .078, .062, .07], [.45, .08, .066, .066], [.65, .054, .046, .042], [.85, .026, .024, .02], [1, .02, .018, .01]],
    rarity: 4, weight: [60, 120], pts: 0, metal: .05,
    fins: { tail: [.24, .72, 1.0, 0], dorsal: [.38, .52, .15, 1.1], dorsal2: [.8, .87, .04, 1], anal: [.8, .87, .04, 1], pect: .22 },
  },
  goldking: {
    zh: '金鳞鱼王', en: 'Golden King', profile: carp.map(([u, a, b, w]) => [u, a * 1.02, b * 1.05, w * 1.1]), pattern: 'arowana', size: [3.5, 3.6], count: 0, tex: 1024, scale: [26, 13], boss: true,
    rarity: 4, weight: [80, 130], pts: 0, metal: .8,
    fins: { tail: [.27, .5, .85, .3], dorsal: [.26, .8, .15, .6], anal: [.66, .86, .12, .6], pect: .24 },
  },
};
export const RARITY = [
  { zh: '普通', en: 'Common', color: '#cfe3e2' },
  { zh: '稀有', en: 'Rare', color: '#5cc8ff' },
  { zh: '史诗', en: 'Epic', color: '#ff8b5c' },
  { zh: '传说', en: 'Legendary', color: '#ffd24a' },
  { zh: '鱼王', en: 'BOSS', color: '#ff4a3a' },
];
