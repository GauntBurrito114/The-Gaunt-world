// すでに Improved Mobs の「飛べる」印が付いたボスから、飛ぶ乗り物を呼ぶ AI(FlyRidingGoal)を外す (claude4、T36)
// ユーザーの決定 (2026-12-05): ボスが読み込まれたときに印を外す KubeJS を作る
//
// 背景(T27、claude2): ヒドラ戦の重さは Improved Mobs の FlyRidingGoal が巨大な当たり判定で空の経路探索をしていたため。
//   minecraft/config/improvedmobs/common.toml の Entity Configs に "#c:bosses|FLYING|GUARDIAN" を足したが、
//   Improved Mobs は飛べるかを最初の 1 回だけ決めて NBT(EntityFlags.canFly、UNDEFINED / TRUE / FALSE)に残し、
//   TRUE のものには読み込むたびに除外を見ずに FlyRidingGoal を付ける(improvedmobs 1.16.0.b の EventCalls.onEntityLoad)
//   本番で印が付いていたのは ferrous_wroughtnaut 25・frostmaw 5(2026-12-05 claude2 がセーブを数えた)
//
// 確かめたこと(jar を javap で確認、2026-12-06):
//   - Improved Mobs は EntityJoinLevelEvent を優先度 NORMAL で受ける(neoforge/events/EventHandler.onEntityLoad)。
//     KubeJS の EntityEvents.spawned も NORMAL なので順番が保証されない → NativeEvents で HIGH に登録する(ascendant.js と同じ)
//   - EntityFlags.get(entity) は public static、canFly は public フィールド(EntityFlags$FlagType)。
//     canFly が FALSE なら FlyRidingGoal を付けない。FALSE は NBT に保存されるので、次からはここを素通りする
// 対象は設定の除外と同じ #c:bosses。設定の除外が効かない(印が TRUE の)個体だけを直す。UNDEFINED は設定の除外に任せる
// 変数名の Bnf はファイル同士で名前がぶつからないようにするため
const $BnfEntityJoinLevelEvent = Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent')
const $BnfEventPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')
const $BnfMob = Java.loadClass('net.minecraft.world.entity.Mob')
const $BnfEntityFlags = Java.loadClass('io.github.flemmli97.improvedmobs.common.utils.EntityFlags')
const $BnfFlagType = Java.loadClass('io.github.flemmli97.improvedmobs.common.utils.EntityFlags$FlagType')
const $BnfTagKey = Java.loadClass('net.minecraft.tags.TagKey')
const $BnfRegistries = Java.loadClass('net.minecraft.core.registries.Registries')
const $BnfBuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const $BnfResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')

const BNF_BOSS_TAG = $BnfTagKey.create($BnfRegistries.ENTITY_TYPE, $BnfResourceLocation.parse('c:bosses'))

// #c:bosses の種類の ID の一覧。最初に使うときに 1 回だけ作る(スクリプトの再読み込みで作り直す)
// 【古い】最初の版は EntityType.is(TagKey) を呼び、is(HolderSet) と区別できず「ambiguous」で失敗した(2026-12-06)
var bnfBossIds = null

function bnfIsBoss(typeId) {
  if (bnfBossIds == null) {
    var ids = {}
    var count = 0
    $BnfBuiltInRegistries.ENTITY_TYPE.getTagOrEmpty(BNF_BOSS_TAG).forEach(holder => {
      ids[String($BnfBuiltInRegistries.ENTITY_TYPE.getKey(holder.value()))] = true
      count++
    })
    if (count == 0) return false // タグがまだ読み込まれていない。次の呼び出しで作り直す
    bnfBossIds = ids
    console.info('boss_no_fly: ' + count + ' entity types in #c:bosses')
  }
  return bnfBossIds[typeId] == true
}

function bnfOnJoin(event) {
  if (event.getLevel().isClientSide()) return
  var entity = event.getEntity()
  if (!(entity instanceof $BnfMob)) return
  var typeId = String(entity.getType())
  if (!bnfIsBoss(typeId)) return
  var flags = $BnfEntityFlags.get(entity)
  if (flags == null || flags.canFly != $BnfFlagType.TRUE) return
  flags.canFly = $BnfFlagType.FALSE
  console.info('boss_no_fly: removed the Improved Mobs fly flag from ' + typeId + ' at ' +
    Math.floor(entity.getX()) + ',' + Math.floor(entity.getY()) + ',' + Math.floor(entity.getZ()))
}

NativeEvents.onEvent($BnfEventPriority.HIGH, $BnfEntityJoinLevelEvent, event => {
  try {
    bnfOnJoin(event)
  } catch (e) {
    console.warn('boss_no_fly: ' + e)
  }
})
