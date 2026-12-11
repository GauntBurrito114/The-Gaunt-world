// 最終武器 Zenith(The Zenith Sword 1.1.2)のレシピ (claude4)
// ユーザーの決定 (2026-09-15): 各 mod の頂点の武器を集めて作る
// 飛ぶ剣の見た目と Iron's の呪文の枠は startup_scripts/zenith_defaults.js で Zenith の既定のデータとして付ける
// (クリエイティブで出したものも同じになるように。完成品にはデータを書かない)
// Apotheosis の称号・ジェムへの対応は data/apotheosis/data_maps/item/loot_category_overrides.json

ServerEvents.recipes(event => {
  // 元のレシピ(バニラの剣 6 本など)と、True Wooden Sword との行き来を消す
  event.remove({ id: 'zenith:zenith' })
  event.remove({ id: 'zenith:true_wooden_sword' })
  event.remove({ id: 'zenith:zenith_from_true_wooden_sword' })

  event.custom({
    type: 'minecraft:crafting_shaped',
    category: 'equipment',
    pattern: [
      'IDS',
      'LPB',
      'FVW',
    ],
    key: {
      I: { item: 'cataclysm:the_incinerator' },
      D: [ // ドラゴンスチールの剣はどれか 1 本
        { item: 'iceandfire:dragonsteel_fire_sword' },
        { item: 'iceandfire:dragonsteel_ice_sword' },
        { item: 'iceandfire:dragonsteel_lightning_sword' },
      ],
      S: { item: 'cataclysm:soul_render' },
      L: [ // 霊魂魔剣は育てても中身のアイテムが変わらない(まどろみのまま表示名だけ変わる)ので、3 段階のどれでも受け付ける
        { item: 'simplyswords:slumbering_lichblade' },
        { item: 'simplyswords:waking_lichblade' },
        { item: 'simplyswords:awakened_lichblade' },
      ],
      // 中央は紅蝕の真珠(神々の真珠 + 紅蝕の結晶 ×4)。超血の月を最終武器への道に結ぶ関門 G6(2026-10-23 ユーザーの決定)
      P: { item: 'kubejs:crimson_eclipse_pearl' },
      B: { item: 'irons_spellbooks:boreal_blade' },
      F: { item: 'twilightforest:fiery_sword' },
      V: { item: 'aether:valkyrie_lance' },
      W: { item: 'deeperdarker:warden_sword' },
    },
    result: {
      id: 'zenith:zenith',
      count: 1,
    },
  }).id('kubejs:zenith')

  // 紅蝕の真珠: 神々の真珠を紅蝕の結晶 4 つで囲む
  // 角にエンドの素材(T55、攻略チャート第 5 版): 竜の息 ×2(エンダードラゴン)・虚空のコア ×2(エンドの砦のエンダーゴーレム)。
  // 真珠は Zenith と天球儀の杖(t55_recipes.js)の両方に使うので、ここに入れれば両方にエンドの素材が要る
  event.custom({
    type: 'minecraft:crafting_shaped',
    category: 'misc',
    pattern: [
      'DCD',
      'CPC',
      'VCV',
    ],
    key: {
      C: { item: 'kubejs:crimson_eclipse_crystal' },
      P: { item: 'apotheosis:godforged_pearl' },
      D: { item: 'minecraft:dragon_breath' },
      V: { item: 'cataclysm:void_core' },
    },
    result: {
      id: 'kubejs:crimson_eclipse_pearl',
      count: 1,
    },
  }).id('kubejs:crimson_eclipse_pearl')
})
