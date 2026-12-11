// T55 ②③ のレシピとドロップの書き換え (claude4、2026-12-11、攻略チャート第 5 版 docs/t53-roadmap.html の「レシピとドロップの書き換え」)
// JSON で上書きした物(同じ ID):
//   - ウォーデンの防具・剣・道具・魔導士の防具・Volume of the Deep の土台 → イグニチウム・竜鋼(魔導士はイグニスの防具・呪文書)
//     data/deeperdarker/recipe/warden_*_smithing.json、data/darkermagic/recipe/warden_*.json
//   - イグニチウム・カーシウムの土台からウォーデンを外す(レシピの輪を断つ) data/cataclysm/recipe/smithing/
//   - 強化された残響の欠片に Abyss のペールの欠片 ×2(深層のインゴットはウォーデンが死ぬと置かれる深層の結晶からも取れるので使わない) data/deeperdarker/recipe/reinforced_echo_shard.json
//   - 灼熱の剣・つるはしのブレイズロッド → カーミナイト data/twilightforest/recipe/equipment/fiery_*.json
// 宝箱・敵のドロップへの追加(NeoForge の add_table): data/kubejs/loot_modifiers/、data/kubejs/loot_table/inject/
//   - Abyss の宝箱と敵に Deeper Darker の素材(ソウルダスト・スカルク骨・レゾナリウム・ソウルクリスタル)
//   - エーテルのダンジョン・黄昏の森の宝箱にネザーウォート

// Abyss の武器と杖(使わない。JEI・EMI からも client_scripts/t55_hide_items.js で隠す)
// ウォーデンの心臓(wardentools)はレーザーを撃つ武器。心臓は Deeper Darker の深層の心(Abyss の入口)の 1 つに寄せる
const T55_ABYSS_WEAPONS = [
  'wardentools:abyssal_scythe',
  'wardentools:radiant_spear',
  'wardentools:radiant_staff',
  'wardentools:warden_heart',
]

// 輝きの防具(Abyss の防具)= T5 の入り口の防具(2026-12-11 ユーザーの決定): ウォーデンの防具 + 輝きのインゴットの鍛冶。
// 輝きのインゴットは Contagion Incarnation(T4 の条件のボス)が近くにいた人数分落とす(下)。作業台のレシピ(インゴット 5〜8 個)は消す
const T55_RADIANT_PARTS = ['helmet', 'chestplate', 'leggings', 'boots']
const T55_RADIANCE_PER_PLAYER = 4 // 防具 1 式分
const T55_CONTAGION_RANGE = 64 // 倒した扱い(gauntabilities のティアの条件)と同じ距離

ServerEvents.recipes(event => {
  T55_ABYSS_WEAPONS.forEach(id => event.remove({ output: id }))

  T55_RADIANT_PARTS.forEach(part => {
    event.remove({ id: 'wardentools:radiance_cristal_' + part })
    event.custom({
      type: 'minecraft:smithing_transform',
      template: { item: 'deeperdarker:warden_upgrade_smithing_template' },
      base: { item: 'deeperdarker:warden_' + part },
      addition: { item: 'wardentools:radiance_ingots' },
      result: { id: 'wardentools:radiance_cristal_' + part, count: 1 },
    }).id('kubejs:radiance_cristal_' + part + '_smithing')
  })

  // 醸造台: ブレイズロッドの代わりにブリーズロッド(地上の試練の間)。元のレシピも残す
  event.custom({
    type: 'minecraft:crafting_shaped',
    category: 'misc',
    pattern: [' R ', 'CCC'],
    key: {
      R: { item: 'minecraft:breeze_rod' },
      C: { tag: 'minecraft:stone_crafting_materials' },
    },
    result: { id: 'minecraft:brewing_stand', count: 1 },
  }).id('kubejs:brewing_stand_from_breeze_rod')

  // ブレイズパウダーを地上の物から少しだけ: ブリーズロッド 1 本 → 2 個(ブレイズロッドと同じ数)
  event.custom({
    type: 'minecraft:crafting_shapeless',
    category: 'misc',
    ingredients: [{ item: 'minecraft:breeze_rod' }],
    result: { id: 'minecraft:blaze_powder', count: 2 },
  }).id('kubejs:blaze_powder_from_breeze_rod')

  // 天球儀の杖(魔導士の最終武器、T5): Zenith と同じ形。各段の杖 8 本 + 中央に紅蝕の真珠(2026-12-11 ユーザーの決定、T30 質問 6)
  // 紅蝕の真珠にはエンドの素材が入っている(zenith.js)
  event.custom({
    type: 'minecraft:crafting_shaped',
    category: 'equipment',
    pattern: [
      'GIA',
      'BPY',
      'SWV',
    ],
    key: {
      G: { item: 'irons_spellbooks:graybeard_staff' },
      I: { item: 'irons_spellbooks:ice_staff' },
      A: { item: 'cataclysm_spellbooks:amber_staff' },
      B: { item: 'irons_spellbooks:blood_staff' }, // improved_blood_staff は翻訳だけあってアイテムが無い(2026-12-11 のログ)
      P: { item: 'kubejs:crimson_eclipse_pearl' },
      Y: { item: 'irons_spellbooks:pyrium_staff' },
      S: { item: 'cataclysm_spellbooks:soul_brazier' },
      W: { item: 'darkermagic:whisper_staff' },
      V: { item: 'cataclysm_spellbooks:void_staff' },
    },
    result: { id: 'gauntabilities:astral_staff', count: 1 },
  }).id('kubejs:astral_staff')
})

// ウォーデンが落とすウォーデンの心臓(wardentools がコードで足す)を落とさない
EntityEvents.drops('minecraft:warden', event => {
  event.getDrops().removeIf(drop => String(drop.getItem().id) === 'wardentools:warden_heart')
})

// Contagion Incarnation が輝きのインゴットを落とす(元は飾りの頭だけ)。近くにいたプレイヤーの人数分
EntityEvents.drops('wardentools:contagion_incarnation', event => {
  var boss = event.entity
  var players = 0
  event.level.players.forEach(p => {
    if (!p.isSpectator() && p.distanceToSqr(boss) <= T55_CONTAGION_RANGE * T55_CONTAGION_RANGE) players++
  })
  if (players < 1) players = 1
  event.addDrop(Item.of('wardentools:radiance_ingots', T55_RADIANCE_PER_PLAYER * players))
  console.info('t55: contagion_incarnation dropped radiance ingots for ' + players + ' player(s)')
})
