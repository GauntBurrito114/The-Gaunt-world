// 血の月の角笛と限定素材の説明文 (claude4)
// アイテムの登録は startup_scripts/blood_moon_items.js、仕組みは server_scripts/blood_moon.js
ItemEvents.modifyTooltips(event => {
  event.add('kubejs:blood_moon_horn', [
    Text.gray(Text.translatable('kubejs.blood_moon.tooltip.blood_moon_horn')),
    Text.darkRed(Text.translatable('kubejs.blood_moon.tooltip.no_sleep')),
  ])
  event.add('kubejs:crimson_eclipse_horn', [
    Text.gray(Text.translatable('kubejs.blood_moon.tooltip.crimson_eclipse_horn')),
    Text.darkRed(Text.translatable('kubejs.blood_moon.tooltip.no_sleep')),
  ])
  // 使い道の行は、攻略ルートの関門(2026-10-23、docs/claude-notes.md の「攻略ルートの作り込み」)で決めたもの
  event.add('kubejs:blood_moon_shard', [
    Text.gray(Text.translatable('kubejs.blood_moon.tooltip.blood_moon_shard')),
    Text.darkAqua(Text.translatable('kubejs.blood_moon.tooltip.uses_shard')),
  ])
  event.add('kubejs:crimson_eclipse_crystal', [
    Text.gray(Text.translatable('kubejs.blood_moon.tooltip.crimson_eclipse_crystal')),
    Text.darkAqua(Text.translatable('kubejs.blood_moon.tooltip.uses_crystal')),
  ])
  event.add('kubejs:crimson_eclipse_pearl', [Text.gray(Text.translatable('kubejs.blood_moon.tooltip.crimson_eclipse_pearl'))])
})
