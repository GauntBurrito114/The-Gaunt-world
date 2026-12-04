// 最終武器 Zenith(The Zenith Sword 1.1.2)で攻撃している間の効果音 (claude4、T22)
// ユーザーの決定 (2026-12-04): 押している間くり返し、0.2〜0.3 秒に 1 回。周りの全員に聞こえ、音量は控えめ。
//   音はバニラか導入済み mod の物を流用する(Terraria の音声は配布に入れない)。
//   候補 3 つ(bettercombat:sword_slash・simplyswords:swing_woosh・バニラのなぎ払い)をユーザーがゲーム内で聞き比べ、
//   バニラのなぎ払い(entity.player.attack.sweep)に決めた
//
// mod の仕組み(zenith-1.1.2.jar を javap で確認、2026-12-04):
//   - mod は効果音を持たない(sounds.json も音を鳴らす呼び出しも無い)
//   - 攻撃キーか使用キーを押している間、ZenithAttackPacket.handle(サーバー)が毎 tick 剣 zenith:zenith_slash を 1 体
//     addFreshEntity する(毎秒 20 本)。持ち主はコンストラクタで設定済み。手のアイテムを使用中(isUsingItem、呪文の詠唱中など)は出さない
//   - EntityEvents.spawned は EntityJoinLevelEvent から呼ばれるので、剣が出るたびにここを通る
// 呪文: Zenith に巻物で呪文を付けても右クリックでは唱えられない(2026-12-04 ユーザーの確認)ので、攻撃と重ならない
// 剣 1 本ごとには鳴らさず、プレイヤーごとに ZS_INTERVAL tick に 1 回だけ鳴らす。
// 音はプレイヤーの位置で playsound(@a)。音量が 1 未満なので聞こえるのは 16 ブロック以内
// 【古い】最初の版は level.getGameTime() と getStringUUID() を使い、「Cannot find function」で鳴らなかった。
//   KubeJS が名前を付け替えている(getTime・getStringUuid。notes/kubejs-quests.md の @RemapForJS の教訓)(2026-12-04)
// 変数名に Zs を付けているのは、同じサーバースクリプト同士で名前がぶつからないようにするため

const ZS_SOUND = 'minecraft:entity.player.attack.sweep'
const ZS_VOLUME = 0.7   // 控えめ(バニラの攻撃音は 1.0)。2026-12-04 ユーザーの要望で 0.4 から上げた
const ZS_INTERVAL = 3   // tick。3 = 0.15 秒に 1 回。2026-12-04 ユーザーの要望で 5(0.25 秒)から短くした
const ZS_PITCH_MIN = 0.9 // 毎回少し高さを変えて、同じ音の連打に聞こえにくくする
const ZS_PITCH_MAX = 1.1

var zsLastTick = {} // プレイヤーの UUID → 最後に鳴らした時刻(ゲーム内の tick)

EntityEvents.spawned('zenith:zenith_slash', event => {
  var owner = event.entity.getOwner()
  if (owner == null || !owner.isPlayer()) return
  var now = Number(event.level.getTime())
  var uuid = String(owner.getStringUuid())
  var last = zsLastTick[uuid]
  // 時刻が戻った(別のディメンションやワールドの時刻)ときにも鳴るよう、差が負なら鳴らす
  if (last != null && now - last < ZS_INTERVAL && now - last >= 0) return
  zsLastTick[uuid] = now
  var pitch = ZS_PITCH_MIN + Math.random() * (ZS_PITCH_MAX - ZS_PITCH_MIN)
  try {
    event.server.runCommandSilent('execute at ' + uuid + ' run playsound ' + ZS_SOUND + ' player @a ~ ~1 ~ ' +
      ZS_VOLUME + ' ' + pitch.toFixed(2))
  } catch (e) {
    console.warn('zenith_sound: failed to play the sound: ' + e)
  }
})

PlayerEvents.loggedOut(event => {
  delete zsLastTick[String(event.player.getStringUuid())]
})
