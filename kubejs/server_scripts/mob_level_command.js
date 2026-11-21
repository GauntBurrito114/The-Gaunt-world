// RPG Mob Leveling System の mob のレベルを変えるコマンド /moblevel (claude4)
// ユーザーの要望 (2026-10-09): mod には好きなレベルにするコマンドが無い(/rml は inspect・recalculate・config・distance だけ)。
//   ユーザーの決定: 新しく湧く mob のレベルをディメンションごとに固定できるようにする。固定はワールドに保存し、解除するまで続ける。
//   今いる mob のレベル変更・計算に戻す・今のレベル表示も入れる。どれも OP(権限 2)専用
//
//   /moblevel set <対象> <レベル>              今いる mob のレベルを変える
//   /moblevel reset <対象>                     変えたレベルを外し、経過日数での計算に戻す
//   /moblevel get <対象>                       今のレベルを表示する
//   /moblevel spawn set <レベル> [ディメンション]  そのディメンションで新しく湧く mob のレベルを固定する(省略時は今いるディメンション)
//   /moblevel spawn clear [ディメンション]        固定を解除する
//   /moblevel spawn list                       固定しているディメンションの一覧
//
// mod の仕組み(2.0.7 の jar を javap で確認、2026-10-09):
//   - レベルはエンティティのタグ am_level_<数値> に保存され、am_got_level が「レベル付け済み」の印。
//     am_level_ のタグがあると経過日数で計算せずその値を使う(ディメンションの上限にも抑えられない)。
//     ただし設定でレベルを固定した mob(mobs の一覧)は、タグより固定値が優先される
//   - mod は EntityJoinLevelEvent(優先度 NORMAL)でレベルを付ける。am_got_level があれば何もしない。
//     例外としてスライムは、読み込むたびにレベルを外して付け直す(分裂した子がタグを受け継ぐため)
//   - RmlApi.recalculate は AttributeScalingService.clear で能力値の修正を外し、そのとき am_level_ と am_got_level のタグも消す。
//     そのあと経過日数からレベルを求め直す。つまり「経過日数での計算に戻す」動きで、決めたレベルを付けるのには使えない
//   - mod がレベルを付ける手順(MobLevelService.applyMobLevel、private)は
//     AttributeScalingService.apply(能力値の修正)→ setHealth(最大体力)→ MobLevelStorage.storeLevel(タグ)
// 決めたレベルを付けるときは、clear のあとにこの手順を公開メソッドでそのままたどる(mlApply)。タグを直接いじらない
// 【古い】最初は storeLevel のあとに RmlApi.recalculate を呼んでいた → recalculate がタグを消すので、レベルが変わらなかった
//   (2026-10-09、ユーザーの確認と調査用コマンドで確認)
// 変数名に Ml を付けているのは、同じサーバースクリプト同士で名前がぶつからないようにするため
const $MlRmlApi = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.api.RmlApi')
const $MlStorage = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.MobLevelStorage')
const $MlClassification = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.EntityClassification')
const $MlAttributes = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.AttributeScalingService')
const $MlCalculation = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.LevelCalculationService')
const $MlEntityJoinLevelEvent = Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent')
const $MlEventPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')
const $MlStartTracking = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$StartTracking')
const $MlServerLevel = Java.loadClass('net.minecraft.server.level.ServerLevel')
const $MlResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')

const ML_MIN_LEVEL = 1
const ML_MAX_LEVEL = 1000
const ML_KEY_SPAWN = 'claude4MobLevelSpawn' // サーバーの永続データ: { ディメンションの ID: レベル }
const ML_SLIME = 'minecraft:slime'

// 【古い】level.dimension().location() と書いた → ワールドに入ったとたんクラッシュした(2026-10-09)。
// KubeJS では level.dimension がプロパティ(KubeJS が足した getDimension、ディメンションの ID)になっていて、関数として呼べない
function mlDimensionId(level) {
  var dimension = level.dimension
  if (dimension instanceof $MlResourceKey) dimension = dimension.location()
  return String(dimension)
}

function mlSpawnLevels(server) {
  return server.persistentData.getCompound(ML_KEY_SPAWN)
}

// Neat の頭上のレベル表示は、クライアントがクライアント側のエンティティのタグから出す。タグはサーバーからクライアントへ送られないので、
// そのままだとクライアントは経過日数で計算したレベルを出してしまう(2026-10-09 ユーザーの確認)。
// そこで、このコマンドでレベルを決めた mob に印のタグ ML_TAG_SYNCED を付け、レベルをクライアントへ送る
// (受け取り: client_scripts/mob_level_display.js が、クライアント側のエンティティに am_level_ のタグを付ける)。
// 送るのは (1) レベルを変えたとき(そのワールドの全員へ) (2) プレイヤーがその mob を見え始めたとき(PlayerEvent$StartTracking)。
// (2) はワールドに入り直したときや、遠くから近づいたときも含む。エンティティの ID はサーバー全体で重ならないので、全員に送ってよい
const ML_TAG_SYNCED = 'claude4_moblevel'
const ML_CHANNEL = 'claude4_moblevel'

function mlSyncData(entity) {
  var stored = $MlStorage.getStoredLevel(entity)
  return { id: entity.getId(), level: stored == null ? -1 : Number(stored) }
}

function mlSyncToAll(server, entity) {
  var data = mlSyncData(entity)
  var it = server.getPlayerList().getPlayers().iterator()
  while (it.hasNext()) it.next().sendData(ML_CHANNEL, data)
}

// 設定でレベルを固定した mob(Mowzie's のボスなど)か。固定の mob は mod の決まりに従い、変えない
function mlIsLocked(entity) {
  return Number($MlCalculation.resolveLockedLevel($MlClassification.entityTypeId(entity))) >= 0
}

// mob のレベルを決めて能力値を付け直す(mod の applyMobLevel と同じ手順)。固定の mob は変えずに false を返す
function mlApply(entity, level) {
  if (mlIsLocked(entity)) return false
  $MlAttributes.clear(entity)
  $MlAttributes.apply(entity, entity, level)
  entity.setHealth(entity.getMaxHealth())
  $MlStorage.storeLevel(entity, level)
  entity.addTag(ML_TAG_SYNCED)
  return true
}

function mlTell(source, text) {
  source.sendSystemMessage(Text.of(text))
}

function mlValidLevel(source, level) {
  if (level >= ML_MIN_LEVEL && level <= ML_MAX_LEVEL) return true
  source.sendFailure(Text.of('レベルは ' + ML_MIN_LEVEL + '〜' + ML_MAX_LEVEL + ' で指定してください'))
  return false
}

// 対象のうち、mod がレベルを付ける mob だけを返す(プレイヤーや対象外の mob を除く)
function mlLevelable(targets) {
  var list = []
  var it = targets.iterator()
  while (it.hasNext()) {
    var entity = it.next()
    if (!$MlClassification.shouldSkip(entity)) list.push(entity)
  }
  return list
}

function mlSetCommand(source, targets, level) {
  if (!mlValidLevel(source, level)) return 0
  var mobs = mlLevelable(targets)
  if (mobs.length === 0) {
    source.sendFailure(Text.of('レベルを付けられる mob がいません'))
    return 0
  }
  var locked = 0
  var server = source.getServer()
  mobs.forEach(entity => {
    if (mlApply(entity, level)) mlSyncToAll(server, entity)
    else locked++
  })
  var message = mobs.length + ' 体のレベルを ' + level + ' にしました'
  if (locked > 0) message += '(うち ' + locked + ' 体は設定でレベルが固定されているため変わりません)'
  mlTell(source, message)
  return mobs.length
}

function mlResetCommand(source, targets) {
  var mobs = mlLevelable(targets)
  if (mobs.length === 0) {
    source.sendFailure(Text.of('レベルを付けられる mob がいません'))
    return 0
  }
  // recalculate はタグを消して経過日数から求め直すので、これだけで計算に戻る。クライアントの表示も計算後のレベルに合わせる
  var server = source.getServer()
  mobs.forEach(entity => {
    $MlRmlApi.recalculate(entity)
    if (entity.getTags().contains(ML_TAG_SYNCED)) {
      mlSyncToAll(server, entity)
      entity.removeTag(ML_TAG_SYNCED)
    }
  })
  mlTell(source, mobs.length + ' 体のレベルを経過日数での計算に戻しました')
  return mobs.length
}

function mlGetCommand(source, entity) {
  if ($MlClassification.shouldSkip(entity)) {
    source.sendFailure(Text.of('この mob にはレベルが付きません'))
    return 0
  }
  var level = Number($MlRmlApi.getLevel(entity))
  mlTell(source, String(entity.getName().getString()) + ' のレベル: ' + level)
  return level
}

function mlSpawnSetCommand(source, level, dimensionLevel) {
  if (!mlValidLevel(source, level)) return 0
  var server = source.getServer()
  var levels = mlSpawnLevels(server)
  var dimension = mlDimensionId(dimensionLevel)
  levels.putInt(dimension, level)
  server.persistentData.put(ML_KEY_SPAWN, levels)
  mlTell(source, dimension + ' で新しく湧く mob のレベルを ' + level + ' に固定しました(今いる mob は変わりません)')
  return 1
}

function mlSpawnClearCommand(source, dimensionLevel) {
  var server = source.getServer()
  var levels = mlSpawnLevels(server)
  var dimension = mlDimensionId(dimensionLevel)
  if (!levels.contains(dimension)) {
    source.sendFailure(Text.of(dimension + ' はレベルを固定していません'))
    return 0
  }
  levels.remove(dimension)
  server.persistentData.put(ML_KEY_SPAWN, levels)
  mlTell(source, dimension + ' のレベルの固定を解除しました(固定中に湧いた mob はそのレベルのままです)')
  return 1
}

function mlSpawnListCommand(source) {
  var levels = mlSpawnLevels(source.getServer())
  var keys = []
  var it = levels.getAllKeys().iterator()
  while (it.hasNext()) keys.push(String(it.next()))
  if (keys.length === 0) {
    mlTell(source, 'レベルを固定しているディメンションはありません')
    return 0
  }
  keys.sort()
  mlTell(source, 'レベルを固定しているディメンション:')
  keys.forEach(dimension => mlTell(source, '  ' + dimension + ': ' + levels.getInt(dimension)))
  return keys.length
}

ServerEvents.commandRegistry(event => {
  var Commands = event.commands
  var Arguments = event.arguments
  event.register(Commands.literal('moblevel')
    .requires(source => source.hasPermission(2))
    .then(Commands.literal('set')
      .then(Commands.argument('targets', Arguments.ENTITIES.create(event))
        .then(Commands.argument('level', Arguments.INTEGER.create(event))
          .executes(ctx => mlSetCommand(ctx.getSource(), Arguments.ENTITIES.getResult(ctx, 'targets'), Number(Arguments.INTEGER.getResult(ctx, 'level')))))))
    .then(Commands.literal('reset')
      .then(Commands.argument('targets', Arguments.ENTITIES.create(event))
        .executes(ctx => mlResetCommand(ctx.getSource(), Arguments.ENTITIES.getResult(ctx, 'targets')))))
    .then(Commands.literal('get')
      .then(Commands.argument('target', Arguments.ENTITY.create(event))
        .executes(ctx => mlGetCommand(ctx.getSource(), Arguments.ENTITY.getResult(ctx, 'target')))))
    .then(Commands.literal('spawn')
      .then(Commands.literal('set')
        .then(Commands.argument('level', Arguments.INTEGER.create(event))
          .executes(ctx => mlSpawnSetCommand(ctx.getSource(), Number(Arguments.INTEGER.getResult(ctx, 'level')), ctx.getSource().getLevel()))
          .then(Commands.argument('dimension', Arguments.DIMENSION.create(event))
            .executes(ctx => mlSpawnSetCommand(ctx.getSource(), Number(Arguments.INTEGER.getResult(ctx, 'level')), Arguments.DIMENSION.getResult(ctx, 'dimension'))))))
      .then(Commands.literal('clear')
        .executes(ctx => mlSpawnClearCommand(ctx.getSource(), ctx.getSource().getLevel()))
        .then(Commands.argument('dimension', Arguments.DIMENSION.create(event))
          .executes(ctx => mlSpawnClearCommand(ctx.getSource(), Arguments.DIMENSION.getResult(ctx, 'dimension')))))
      .then(Commands.literal('list')
        .executes(ctx => mlSpawnListCommand(ctx.getSource())))))
})

// 固定したディメンションで新しく湧く mob に、固定のレベルを付ける
// mod より先(優先度 HIGH)に受け、まだレベルが付いていない mob だけを対象にする。
// 「湧いた」と「読み込み直した」の区別に loadedFromDisk は使わない: 構造物と一緒に生成された mob は、
// 初めて読み込まれるときも loadedFromDisk が true になるため。レベル付け済み(am_got_level)かどうかで区別する
// スライムは mod が読み込むたびにレベルを外して付け直すので、mod の後(優先度 LOW)にもう一度付ける。
// 固定を解除した後に読み込まれたスライムは、mod の計算どおりのレベルに戻る(mod 本来の動きと同じ)
//
// この処理で例外が出るとサーバーごとクラッシュする(2026-10-09 に起きた)。try で受け、ログに 1 回だけ警告を出して続ける
var mlJoinWarned = false

function mlOnJoin(event, slimePass) {
  try {
    var level = event.getLevel()
    if (!(level instanceof $MlServerLevel)) return
    var levels = mlSpawnLevels(level.getServer())
    if (levels.isEmpty()) return
    var entity = event.getEntity()
    if (slimePass) {
      if (String($MlClassification.entityTypeId(entity)) !== ML_SLIME) return
    } else if ($MlStorage.hasBeenLeveled(entity)) {
      return
    }
    if ($MlClassification.shouldSkip(entity)) return
    var dimension = mlDimensionId(level)
    if (!levels.contains(dimension)) return
    mlApply(entity, levels.getInt(dimension))
  } catch (e) {
    if (!mlJoinWarned) {
      mlJoinWarned = true
      console.warn('mob_level_command.js: 湧いた mob にレベルを付けられませんでした(以後この警告は出しません): ' + e)
    }
  }
}

// プレイヤーが mob を見え始めたら、このコマンドで決めたレベルをそのプレイヤーへ送る(Neat の表示を合わせるため)。
// NeoForge はエンティティの出現をクライアントへ送った後にこの出来事を出すので、受け取った時点でクライアントにはその mob がいる
function mlOnStartTracking(event) {
  try {
    var entity = event.getTarget()
    if (!entity.getTags().contains(ML_TAG_SYNCED)) return
    event.getEntity().sendData(ML_CHANNEL, mlSyncData(entity))
  } catch (e) {
    if (!mlJoinWarned) {
      mlJoinWarned = true
      console.warn('mob_level_command.js: レベルの表示をクライアントへ送れませんでした(以後この警告は出しません): ' + e)
    }
  }
}

NativeEvents.onEvent($MlStartTracking, event => mlOnStartTracking(event))
NativeEvents.onEvent($MlEventPriority.HIGH, $MlEntityJoinLevelEvent, event => mlOnJoin(event, false))
NativeEvents.onEvent($MlEventPriority.LOW, $MlEntityJoinLevelEvent, event => mlOnJoin(event, true))
