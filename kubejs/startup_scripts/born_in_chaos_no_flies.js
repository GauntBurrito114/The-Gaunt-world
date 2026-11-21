// Born in Chaos: 腐敗臭などハエ関連の効果を付かなくする (claude4)
// ユーザーの決定 (2026-09-15)。ハエの mob の出現の禁止は server_scripts/born_in_chaos_no_flies.js
//
// NeoForge の MobEffectEvent.Applicable で DO_NOT_APPLY にすると、LivingEntity.addEffect が効果を付けない。
// Born in Chaos 1.7.6 は効果の付与に forceAddEffect を使っていない(jar で確認)ので、
// 腐った肉などの食べ物・mob の攻撃・/effect give のすべてがここを通る。
// startup_scripts に置くのは、リスナーを起動時に 1 回だけ登録するため(/reload で重複しない)
const $MobEffectApplicable = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable')
const $MobEffectApplicableResult = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable$Result')

const BIC_FLY_EFFECTS = [
  'born_in_chaos_v1:rotten_smell',        // Rotten Stink(腐敗臭)。効いている間 Corpse Fly を呼ぶ
  'born_in_chaos_v1:infestationof_flies', // Infestation of Flies。Decaying Zombie を Swarmer に変える
  'born_in_chaos_v1:myiasis',             // Myiasis。Bloody Gadfly の攻撃で付く
]

NativeEvents.onEvent($MobEffectApplicable, event => {
  const id = String(event.getEffectInstance().getEffect().getRegisteredName())
  if (BIC_FLY_EFFECTS.includes(id)) {
    event.setResult($MobEffectApplicableResult.DO_NOT_APPLY)
  }
})
