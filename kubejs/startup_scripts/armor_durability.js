// 防具と盾の耐久値を 1.5 倍にする (claude4)
// ユーザーの決定 (2026-11-28)、数値は claude1(docs/claude-notes.md「防具の耐久の減り方」と claude4 への引き継ぎ)。
// 耐久力のエンチャントの式を道具と同じにしたのは data/minecraft/enchantment/unbreaking.json
//
//   対象: 全 mod の防具(ArmorItem。狼の鎧などの AnimalArmorItem を含む)と盾(ShieldItem、または盾として防げる物)のうち、耐久がある物
//   対象外: エリトラ(ユーザーの決定。ElytraItem は ArmorItem ではない)、Accessories の枠の装身具
//
// KubeJS 2101.7.2 の ItemEvents.modification は FMLLoadCompleteEvent で動く(jar で確認)。全 mod のアイテムの登録と、
// Epic Knights の config/epicknights/armor.json5(アイテムを作るときに Properties.durability へ入れる)の後なので、
// 設定で上書きした値にも 1.5 倍が掛かる。変えるのはアイテムの既定の max_damage なので、ワールドにある防具にも効く
// (アイテムごとに max_damage を書き込まれた物は除く)
const $AdBuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const $AdDataComponents = Java.loadClass('net.minecraft.core.component.DataComponents')
const $AdArmorItem = Java.loadClass('net.minecraft.world.item.ArmorItem')
const $AdShieldItem = Java.loadClass('net.minecraft.world.item.ShieldItem')
const $AdItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
const $AdItemAbilities = Java.loadClass('net.neoforged.neoforge.common.ItemAbilities')

const AD_MULTIPLIER = 1.5

function adIsShield(item) {
  if (item instanceof $AdShieldItem) return true
  try {
    return item.canPerformAction(new $AdItemStack(item), $AdItemAbilities.SHIELD_BLOCK)
  } catch (e) {
    return false
  }
}

ItemEvents.modification(event => {
  var adCount = 0
  $AdBuiltInRegistries.ITEM.forEach(item => {
    var adMax = item.components().get($AdDataComponents.MAX_DAMAGE)
    if (adMax == null || adMax <= 0) return
    if (!(item instanceof $AdArmorItem) && !adIsShield(item)) return
    var adNew = Math.floor(adMax * AD_MULTIPLIER)
    event.modify(String($AdBuiltInRegistries.ITEM.getKey(item)), m => { m.maxDamage = adNew })
    adCount++
  })
  console.info('[claude4] armor_durability: ' + adCount + ' items x' + AD_MULTIPLIER)
})
