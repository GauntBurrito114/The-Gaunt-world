// ターゲットダミー(MmmMmmMmmMmm の dummmmmmy:target_dummy)の mob のレベル(RML)を、OP でないプレイヤーも変えられるコマンド /dummylevel (claude4、T23)
// ユーザーの決定 (2026-12-04): レベル = RML の Lv、操作 = コマンド。変えられるのはダミーだけ(ほかの mob はサバイバルでは変えられないまま)
//
//   /dummylevel <レベル>  見ているダミー(無ければ DL_NEAR_RADIUS ブロック以内で一番近いダミー)のレベルを変える
//   /dummylevel          同じ選び方で、ダミーの今のレベルを表示する
//
// 確かめたこと(jar を javap で確認、2026-12-04):
//   - TargetDummyEntity は Mob を継承。RML の EntityClassification.shouldSkip はプレイヤーと banned の一覧だけを除き、hostileOnly は false なので、
//     ダミーにも置いたときに経過日数のレベルが付く
//   - RML がレベルで上げる能力値(config/rpgmoblevelingsystem/attributes_settings.json): 最大体力 +1/Lv(上限 60)・防具値 +0.1/Lv(上限 10)・
//     攻撃力など。ダミーの表示するダメージは体力の減り(setHealth の差)から数えるので、防具値を引いた後の値になり、レベルが効く。
//     体力は普段は無限で、ボスモード(旗を持たせる、体力 200)のときだけ最大体力の上乗せが効く
// レベルの付け方は /moblevel(mob_level_command.js の mlApply)と同じ手順で、頭上の Lv 表示も同じしくみ
// (印のタグ claude4_moblevel と、チャンネル claude4_moblevel で client_scripts/mob_level_display.js へ送る)で合わせる。
// 見え始めたときの再送は mob_level_command.js の StartTracking の処理が印のタグを見て行う。
// 別のファイルの関数には頼らず、要る部分はここに持つ(変数名の Dl はファイル同士で名前がぶつからないようにするため)
const $DlDummy = Java.loadClass('net.mehvahdjukaar.dummmmmmy.common.TargetDummyEntity')
const $DlRmlApi = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.api.RmlApi')
const $DlStorage = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.MobLevelStorage')
const $DlAttributes = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.AttributeScalingService')

const DL_MIN_LEVEL = 1
const DL_MAX_LEVEL = 100     // RML のディメンションの上限で一番高いもの(エンドの 100、dimensions_settings.json)
const DL_LOOK_DISTANCE = 16  // 見ているダミーを探す距離(ブロック)
const DL_NEAR_RADIUS = 8     // 見ていないときに近くのダミーを探す範囲(ブロック)
const DL_TAG_SYNCED = 'claude4_moblevel' // mob_level_command.js の ML_TAG_SYNCED と同じ
const DL_CHANNEL = 'claude4_moblevel'    // mob_level_command.js の ML_CHANNEL と同じ

// 見ているダミー。無ければ近くで一番近いダミー。どちらも無ければ null
function dlFindDummy(player) {
  var looked = player.rayTraceEntity(DL_LOOK_DISTANCE, e => e instanceof $DlDummy)
  if (looked != null) return looked
  var nearest = null
  var best = 0
  var list = player.level.getEntitiesOfClass($DlDummy, player.getBoundingBox().inflate(DL_NEAR_RADIUS))
  for (var i = 0; i < list.size(); i++) {
    var dummy = list.get(i)
    var d = Number(player.distanceToEntitySqr(dummy))
    if (d > DL_NEAR_RADIUS * DL_NEAR_RADIUS) continue
    if (nearest == null || d < best) {
      nearest = dummy
      best = d
    }
  }
  return nearest
}

function dlGetDummyOrFail(source) {
  var player = source.getPlayer()
  if (player == null) {
    source.sendFailure(Text.of('このコマンドはプレイヤーだけが使えます'))
    return null
  }
  var dummy = dlFindDummy(player)
  if (dummy == null) {
    source.sendFailure(Text.of('ターゲットダミーが見つかりません(見ているか、' + DL_NEAR_RADIUS + ' ブロック以内に置いてください)'))
  }
  return dummy
}

function dlShowCommand(source) {
  var dummy = dlGetDummyOrFail(source)
  if (dummy == null) return 0
  var level = Number($DlRmlApi.getLevel(dummy))
  source.sendSystemMessage(Text.of('ターゲットダミーのレベル: ' + level + '(/dummylevel <' + DL_MIN_LEVEL + '〜' + DL_MAX_LEVEL + '> で変えられます)'))
  return level
}

function dlSetCommand(source, level) {
  if (level < DL_MIN_LEVEL || level > DL_MAX_LEVEL) {
    source.sendFailure(Text.of('レベルは ' + DL_MIN_LEVEL + '〜' + DL_MAX_LEVEL + ' で指定してください'))
    return 0
  }
  var dummy = dlGetDummyOrFail(source)
  if (dummy == null) return 0
  // mod の applyMobLevel と同じ手順(mob_level_command.js の mlApply と同じ)
  $DlAttributes.clear(dummy)
  $DlAttributes.apply(dummy, dummy, level)
  dummy.setHealth(dummy.getMaxHealth())
  $DlStorage.storeLevel(dummy, level)
  dummy.addTag(DL_TAG_SYNCED)
  // 頭上の Lv 表示を、今いる全員のクライアントで合わせる
  var stored = $DlStorage.getStoredLevel(dummy)
  var data = { id: dummy.getId(), level: stored == null ? -1 : Number(stored) }
  source.getServer().getPlayers().forEach(p => p.sendData(DL_CHANNEL, data))
  source.sendSystemMessage(Text.of('ターゲットダミーのレベルを ' + level + ' にしました'))
  return 1
}

ServerEvents.commandRegistry(event => {
  var Commands = event.commands
  var Arguments = event.arguments
  // OP でなくても使える(requires を付けない)。変えられるのはダミーだけ
  event.register(Commands.literal('dummylevel')
    .executes(ctx => dlShowCommand(ctx.getSource()))
    .then(Commands.argument('level', Arguments.INTEGER.create(event))
      .executes(ctx => dlSetCommand(ctx.getSource(), Number(Arguments.INTEGER.getResult(ctx, 'level'))))))
})
