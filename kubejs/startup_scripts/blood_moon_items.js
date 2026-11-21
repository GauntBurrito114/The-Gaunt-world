// 血の月・超血の月を呼ぶ角笛と、限定素材のアイテム (claude4)
// ユーザーの決定 (2026-10-04)。仕組みは server_scripts/blood_moon.js、説明文は client_scripts/blood_moon_tooltips.js
// 名前は仮。角笛 2 つの絵はユーザーのデザイン(pack/kubejs/assets/kubejs/textures/item/blood_moon_horn.png・crimson_eclipse_horn.png)。
// 限定素材 2 つはまだバニラの絵を借りている。絵を差し替えるときは、texture の行と、角笛はモデル(下の説明)の layer0 も変える
//
// 角笛のモデルは pack/kubejs/assets/kubejs/models/item/ に手書きで置いている(KubeJS が自動で作るモデルより優先される)。
// バニラのヤギの角笛と同じく、普段のモデルと吹いている間のモデル(<名前>_tooting)の 2 つで、吹いている間は
// 判定値 minecraft:tooting で切り替えて口元へ持ってくる。位置などの値はバニラの goat_horn.json / tooting_goat_horn.json の写し。
// tooting はバニラではヤギの角笛にしか登録されていないので、下の ItemEvents.modelProperties で角笛 2 つにも登録している
const $BmRarity = Java.loadClass('net.minecraft.world.item.Rarity')
const $BmUseAnim = Java.loadClass('net.minecraft.world.item.UseAnim')

// 角笛を吹き切るまでの時間(tick)。ヤギの角笛と同じく、右クリックを押している間は口元に構える(TOOT_HORN)。
// 吹き切ると server_scripts/blood_moon.js が予約・消費・お知らせを行う。途中で離すと何も起きない
const BM_HORN_BLOW_TICKS = 60

StartupEvents.registry('item', event => {
  // 血月の角笛: 吹くと次の夜に血の月を呼ぶ
  event.create('blood_moon_horn')
    .texture('kubejs:item/blood_moon_horn') // ユーザーのデザイン(2026-10-04)
    .maxStackSize(16)
    .rarity($BmRarity.UNCOMMON)
    .useAnimation($BmUseAnim.TOOT_HORN)
    .useDuration((stack, entity) => BM_HORN_BLOW_TICKS)
    .use((level, player, hand) => true)

  // 紅蝕の角笛: 吹くと次の夜に超血の月を呼ぶ
  event.create('crimson_eclipse_horn')
    .texture('kubejs:item/crimson_eclipse_horn') // ユーザーのデザイン(2026-10-04)
    .maxStackSize(16)
    .rarity($BmRarity.EPIC)
    .useAnimation($BmUseAnim.TOOT_HORN)
    .useDuration((stack, entity) => BM_HORN_BLOW_TICKS)
    .use((level, player, hand) => true)

  // 血月の欠片: 血の月の間に倒した敵が落とす
  event.create('blood_moon_shard')
    .texture('minecraft:item/redstone')
    .rarity($BmRarity.UNCOMMON)

  // 紅蝕の結晶: 超血の月の間に倒した敵が落とす。使い道は紅蝕の真珠(2026-10-23 ユーザーの決定)
  event.create('crimson_eclipse_crystal')
    .texture('minecraft:item/amethyst_shard')
    .rarity($BmRarity.EPIC)

  // 紅蝕の真珠: 神々の真珠 + 紅蝕の結晶 ×4。Zenith の中央の材料(2026-10-23 ユーザーの決定、攻略ルートの関門 G6)。
  // 絵は claude4 が Apotheosis の神々の真珠(9 コマのきらめきの動き)を、紅蝕の角笛(ユーザーの絵)の赤に塗り替えたもの。
  // 動きは同じ名前の .png.mcmeta(神々の真珠の写し)
  event.create('crimson_eclipse_pearl')
    .texture('kubejs:item/crimson_eclipse_pearl')
    .maxStackSize(1)
    .rarity($BmRarity.EPIC)
})

// 吹いている間だけ 1 になる判定値(バニラのヤギの角笛と同じ条件)。描画のたびに呼ばれるので、エラーでも 0 を返して描画を止めない。
// 同じアイテムかどうかは、ゲーム内で動いたことを確かめたアイテム ID(.id)で比べる
ItemEvents.modelProperties(event => {
  event.register(['kubejs:blood_moon_horn', 'kubejs:crimson_eclipse_horn'], 'minecraft:tooting', (stack, level, entity, seed) => {
    try {
      return entity != null && entity.isUsingItem() && String(entity.getUseItem().id) === String(stack.id) ? 1 : 0
    } catch (e) {
      return 0
    }
  })
})
