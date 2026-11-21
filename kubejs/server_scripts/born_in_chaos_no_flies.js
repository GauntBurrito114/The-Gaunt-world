// Born in Chaos: ハエの mob 3 種をどの経路でも出現させない (claude4)
// ユーザーの決定 (2026-09-15)。腐敗臭などの効果の無効化は startup_scripts/born_in_chaos_no_flies.js
//
// EntityEvents.spawned は NeoForge の EntityJoinLevelEvent(サーバー側)から呼ばれる。
// 自然スポーン・/summon・スポーンエッグ・他の mob からの呼び出し・チャンク読み込みで戻る保存済みの個体のすべてが通り、
// cancel するとワールドに入らない(保存済みの個体は消える)
const BIC_FLY_MOBS = [
  'born_in_chaos_v1:corpse_fly',    // Corpse Fly
  'born_in_chaos_v1:bloody_gadfly', // Bloody Gadfly
  'born_in_chaos_v1:swarmer',       // Swarmer(ハエの群れ)
]

BIC_FLY_MOBS.forEach(type => {
  EntityEvents.spawned(type, event => {
    event.cancel()
  })
})
