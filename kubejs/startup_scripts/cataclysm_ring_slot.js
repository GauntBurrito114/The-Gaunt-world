// Cataclysm の恨みの指輪を、共通の指輪の枠に着けても効くようにする (claude4)
// 装備枠の統合(2026-11-27 claude1、docs/claude-notes.md「装備枠の統合」)の続き。
// Cataclysm 独自の枠 rings をやめ、data/curios/tags/item/ring.json で共通の指輪の枠(ring)に入れた
//
// Cataclysm 3.33 の仕組み(jar を javap で確認、2026-11-27):
//   - 恨みの指輪(cataclysm:ring_of_grudged)は CuriosItem.withAttributes("rings", クリティカルダメージ +10 ADD_VALUE)。
//     CuriosItem.getAttributeModifiers は SlotContext.identifier() が "rings" と等しいときだけ能力値を付けるので、
//     ring の枠に着けると何も付かない。その後に CurioAttributeModifierEvent を出すので、ここで同じ能力値を足す
//   - ベルト 2 種は withSlotModifier("talisman", 2)(着けると護符の枠 +2)だけで、枠の名前を見ない。ベルトの枠でもそのまま効く
// startup_scripts に置くのは、リスナーを起動時に 1 回だけ登録するためと、クライアント(説明文)でも同じ値を出すため
const $CrCurioAttributeModifierEvent = Java.loadClass('top.theillusivec4.curios.api.event.CurioAttributeModifierEvent')
const $CrBuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const $CrResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
const $CrAttributeModifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
const $CrOperation = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')

const CR_RING = 'cataclysm:ring_of_grudged'
const CR_SLOT = 'ring'
const CR_CRIT_DAMAGE = 'cataclysm:additional_critical_damage'
const CR_CRIT_AMOUNT = 10.0 // Cataclysm の rings の枠での値と同じ
let crCritHolder = null // 能力値は起動スクリプトの後に登録されるので、初めて使うときに引く
let crFailed = false
let crLoggedSlot = false // 指輪が通った枠の名前を最初の 1 回だけ記録する(効かないときの手がかり)

// 変数は関数の先頭で var にしておく。try の中で const にすると、呼び出したときに
// Rhino が「redeclaration of var stack」を出した(2026-11-27、テスト用のワールドで確認)
NativeEvents.onEvent($CrCurioAttributeModifierEvent, event => {
  if (crFailed) return
  var crStack, crSlot, crId
  try {
    crStack = event.getItemStack()
    if (String($CrBuiltInRegistries.ITEM.getKey(crStack.getItem())) !== CR_RING) return
    crSlot = event.getSlotContext()
    if (!crLoggedSlot) {
      crLoggedSlot = true
      console.info('[claude4] cataclysm_ring_slot: ring_of_grudged in slot ' + crSlot.identifier())
    }
    if (String(crSlot.identifier()) !== CR_SLOT) return
    if (crCritHolder == null) {
      crCritHolder = $CrBuiltInRegistries.ATTRIBUTE.getHolder($CrResourceLocation.parse(CR_CRIT_DAMAGE)).orElseThrow()
    }
    crId = $CrResourceLocation.fromNamespaceAndPath('kubejs', 'ring_of_grudged_' + crSlot.index())
    event.addModifier(crCritHolder, new $CrAttributeModifier(crId, CR_CRIT_AMOUNT, $CrOperation.ADD_VALUE))
  } catch (e) {
    // 例外を投げると装備の処理ごと落ちるので、1 度だけ記録して以後は何もしない
    crFailed = true
    console.error('[claude4] cataclysm_ring_slot: ' + e)
  }
})
