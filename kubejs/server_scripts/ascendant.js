// RPG Mob Leveling System の精鋭(Ascendant)を KubeJS で作り直す (claude4)
// ユーザーの決定 (2026-11-29): mod の精鋭は不具合が多いので、抽選・効果・戦利品は mod と同じにして作り直す
//
// mod 2.0.7 の精鋭(AscendantService を javap で確認、2026-11-29):
//   - mob が読み込まれるたび(EntityJoinLevelEvent、優先度 NORMAL)に、タグ am_ascendant が無ければ抽選する。
//     条件は canBeAscendant(mobs_list_settings.json)の種類で、レベルが ascendantEffectsMinLevel 以上。
//     ascendantEffectsChance の確率で精鋭になり、am_ascendant を付ける
//   - randomEffects が true なら 6000 tick(5 分)の 力 II・移動速度上昇・耐性・再生 を付ける
//   - ascendantLootTable を タグ am_ascendant_loot:<表> に入れ、倒されたら(LivingDeathEvent)その場に戦利品を出して雷を落とす
// mod の不具合(ユーザーの報告と jar で確認):
//   (1) ボスバーをバニラの /bossbar コマンドで作り、戦利品も /loot コマンドで出す。サーバーのコマンドとして実行するので、
//       そのたびに OP のチャットへ通知が出る(「カスタムボスバー[Ascendant]を作成しました」など)
//   (2) ボスバーを見せる相手 @a[distance=..48] がサーバーのコマンドの位置(初期スポーン地点)から測られる。
//       初期スポーンの近くにいると全部の精鋭のボスバーが見える。体力の値は湧いたときのまま動かず、
//       倒したときしか消さないので、デスポーンした精鋭のボスバーはワールドに残り続ける
//   (3) 精鋭にならなかった mob も、読み込まれるたびに抽選し直す(チャンクを読み込み直すほど精鋭が増える)
//   (4) 戦利品のコマンドにディメンションを指定していないので、ネザーやエンドで倒すとオーバーワールドの同じ座標に出る
// 作り直し:
//   - mod より先(HIGH)に、am_ascendant の無い mob へ一時的に am_ascendant を付けて、mod の抽選を止める。
//     mod の後(LOW)に一時的なタグを外し、こちらで 1 体につき 1 回だけ抽選する(レベルは mod が付けた後なので読める)
//   - 精鋭の印は AS_TAG(am_ascendant も付けたままにする)。抽選済みの印は AS_TAG_ROLLED
//   - ボスバーはコマンドを使わずに作る(id kubejs:ascendant_<UUID>)。10 tick ごとに体力を合わせ、
//     その mob から 48 ブロック以内・同じディメンションのプレイヤーにだけ見せる。mob がいなくなったら(倒れた・デスポーン・
//     チャンクの読み込み外)消し、また読み込まれたら作り直す
//   - 倒されたときは、mod より先(HIGH)に am_ascendant を外して mod の処理を止め、最後(LOWEST、取り消されなかったとき)に
//     通知を出さないコマンドで戦利品を出し、雷を落とす
//   - mod が作ったボスバー(minecraft:am_<UUID>)は全部消す。その mob が今いれば、こちらの精鋭として引き継ぐ
// 数値(確率・レベル・戦利品の表・対象の mob)は mod の設定をそのまま読む
// ユーザーの決定 (2026-12-05、T32): 精鋭のボスバーと、倒したときの雷は要らない → AS_SHOW_BAR・AS_LIGHTNING を false にして止めた。
//   抽選・効果・戦利品はそのまま。ボスバーの片付け(10 tick ごと)は残すので、ワールドに保存済みのこちらのバー・mod のバーは消える
//   (止める前の 2026-12-05 に T32 で players() と雷の moveTo を直し、どちらも動くことをユーザーが確認済み。戻すときは true にするだけ)
const $AsModConfig = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.config.ModConfig')
const $AsStorage = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.MobLevelStorage')
const $AsClassification = Java.loadClass('tn.nightbeam.rpgmoblevelingsystem.gameplay.EntityClassification')
const $AsEntityJoinLevelEvent = Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent')
const $AsLivingDeathEvent = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDeathEvent')
const $AsEventPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')
const $AsServerLevel = Java.loadClass('net.minecraft.server.level.ServerLevel')
const $AsLivingEntity = Java.loadClass('net.minecraft.world.entity.LivingEntity')
const $AsResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
const $AsArrayList = Java.loadClass('java.util.ArrayList')
const $AsBossBarColor = Java.loadClass('net.minecraft.world.BossEvent$BossBarColor')
const $AsMobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
const $AsMobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects')
const $AsEntityType = Java.loadClass('net.minecraft.world.entity.EntityType')

// 精鋭になる確率(mob の種類 → 確率)。表に無い種類は精鋭にしない (T35、2026-12-05)
// 数字は claude1 が管理する(構成全体の釣り合いの話なので)。変えるときはここの数字だけを直す。
// 確率の案はユーザー了承済み(2026-12-05)。トラップ・スポナーで稼げる mob は対象から外さず、確率を低くする(ユーザーの決定)。
// レベルの条件は mod の ascendantEffectsMinLevel(50)をそのまま使う。オーバーワールドは Lv の上限が 40 なので、ここで精鋭は出ない
// 【古い】2026-11-29〜12-05 は mod の canBeAscendant(ゾンビ・スケルトン)と ascendantEffectsChance(一律 0.5)で抽選していた。
//   mod の設定の canBeAscendant は今は「mod の抽選を止める対象」にだけ使う(下の asOnJoinEarly)
// 分裂する mob(マグマキューブ・スラッジ。どちらもバニラの Slime を継ぐ)の子は、バニラの分裂がタグを写さないので精鋭の印を引き継がず、
// 子も 1 体ずつ抽選される(Deeper Darker 1.4.1 の Sludge を javap で確認。分裂は Slime のまま)
const AS_CHANCES = {
  // 今までの対象
  'minecraft:zombie': 0.5,
  'minecraft:skeleton': 0.5,
  // ネザー
  'minecraft:wither_skeleton': 0.2,
  'minecraft:piglin': 0.2,
  'minecraft:hoglin': 0.15,
  'betternether:jungle_skeleton': 0.3,
  'betternether:naga': 0.2,
  'minecraft:zombified_piglin': 0.03, // トラップ・スポナーで稼げるので低く
  'minecraft:blaze': 0.05,            // 同上
  'minecraft:magma_cube': 0.05,       // 同上
  // エンド(自然に湧く敵はこの 2 つだけ。どちらもトラップで稼げるので低く)
  'minecraft:enderman': 0.1,
  'minecraft:shulker': 0.05,
  // エーテル
  'aether:cockatrice': 0.3,
  'aether:zephyr': 0.2,
  'aether:blue_swet': 0.2,
  'aether:golden_swet': 0.2,
  // 黄昏の森
  'twilightforest:skeleton_druid': 0.3,
  'twilightforest:kobold': 0.3,
  'twilightforest:mist_wolf': 0.2,
  'twilightforest:winter_wolf': 0.2,
  'twilightforest:yeti': 0.2,
  'twilightforest:king_spider': 0.3,
  'minecraft:spider': 0.3,
  // Otherside(Deeper Darker)
  'deeperdarker:sculk_snapper': 0.3,
  'deeperdarker:shattered': 0.3,
  'deeperdarker:sculk_centipede': 0.3,
  'deeperdarker:stalker': 0.3,
  'deeperdarker:sludge': 0.1,
  // 入れない(0): ガスト・エーコーの花・蚊の群れ・ファントム(表に書かなければ 0)
}

const AS_TAG_MOD = 'am_ascendant'            // mod の精鋭の印(mod はこれがあると抽選しない)
const AS_TAG = 'claude4_ascendant'          // こちらの精鋭の印
const AS_TAG_ROLLED = 'claude4_asc_rolled'  // 抽選済み
const AS_TAG_BLOCK = 'claude4_asc_block'    // mod の抽選を止めるために一時的に am_ascendant を付けた印
const AS_TAG_LOOT = 'am_ascendant_loot:'    // mod と同じ形(am_ascendant_loot:<表>)
const AS_BAR_NS = 'kubejs'
const AS_BAR_PREFIX = 'ascendant_'
const AS_MOD_BAR_PREFIX = 'am_'             // mod のボスバー minecraft:am_<UUID>
const AS_RANGE = 48                         // ボスバーを見せる距離(mod と同じ)
const AS_EFFECT_TICKS = 6000                // 効果の長さ(mod と同じ)
const AS_UPDATE_TICKS = 10
const AS_SHOW_BAR = false                   // 精鋭のボスバーを出すか(2026-12-05 ユーザーの決定で出さない)
const AS_LIGHTNING = false                  // 倒したときに雷を落とすか(2026-12-05 ユーザーの決定で落とさない)

// この処理で例外が出るとサーバーごと落ちるので、try で受けて、場所ごとに 1 回だけ警告を出す
// 【古い】前は全体で 1 回だけだったので、最初の警告の後ろにある別の失敗が見えなかった(2026-11-30)
var asWarned = {}
function asWarn(where, e, detail) {
  if (asWarned[where]) return
  asWarned[where] = true
  console.warn('ascendant.js: ' + where + (detail ? '(' + detail + ')' : '') + ' で失敗しました(以後この場所の警告は出しません): ' + e)
}

// mob の UUID の文字列。KubeJS は Entity.getUUID / getStringUUID の名前を getUuid / getStringUuid に付け替えていて、
// 元の名前では呼べない(「Cannot find function getUUID」、2026-11-30。KubeJS の EntityMixin の @RemapForJS で確認)
function asUuid(entity) {
  return String(entity.getStringUuid())
}

function asHasTag(entity, tag) {
  return entity.getTags().contains(tag)
}

function asBarId(entity) {
  return $AsResourceLocation.fromNamespaceAndPath(AS_BAR_NS, AS_BAR_PREFIX + asUuid(entity))
}

function asBarTitle(entity) {
  var level = $AsStorage.getStoredLevel(entity)
  var name = String(entity.getName().getString())
  return Text.of('精鋭 ' + name + (level == null ? '' : ' Lv' + Math.floor(Number(level))))
}

// 精鋭のボスバーを作る(あれば何もしない)。見せる相手と体力は毎回の更新で合わせる
function asEnsureBar(server, entity) {
  if (!AS_SHOW_BAR) return
  asTracked[asUuid(entity)] = entity
  var bars = server.getCustomBossEvents()
  var id = asBarId(entity)
  if (bars.get(id) != null) return
  var bar = bars.create(id, asBarTitle(entity))
  bar.setColor($AsBossBarColor.RED)
  asUpdateBar(bar, entity)
}

function asRemoveBar(bars, bar) {
  bar.removeAllPlayers()
  bars.remove(bar)
}

function asUpdateBar(bar, entity) {
  bar.setMax(Math.max(1, Math.ceil(entity.getMaxHealth())))
  bar.setValue(Math.max(0, Math.ceil(entity.getHealth())))
  var near = new $AsArrayList()
  // 【古い】entity.level.players() と書いた → 「Cannot call property players ... It is not a function, it is "object"」で、
  //   バーに人が入らなかった(2026-12-05 claude1 がログで発見、T32)。KubeJS からは ServerLevel の同名のフィールド players が見えて、
  //   メソッドを隠す。同じ一覧を返す getPlayers(条件) を使う(引数があるので Rhino のプロパティにならない)
  var it = entity.level.getPlayers(p => true).iterator()
  while (it.hasNext()) {
    var player = it.next()
    if (player.isSpectator()) continue
    // distanceToSqr(Entity) も KubeJS が distanceToEntitySqr に付け替えているので、座標で測る
    if (player.distanceToSqr(entity.getX(), entity.getY(), entity.getZ()) <= AS_RANGE * AS_RANGE) near.add(player)
  }
  bar.setPlayers(near)
}

const AS_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// 精鋭になる確率(表に無い種類は 0)
function asChance(entity) {
  var chance = AS_CHANCES[String($AsClassification.entityTypeId(entity))]
  return chance == null ? 0 : Number(chance)
}

// 精鋭になれる種類か(AS_CHANCES で確率が 0 より大きい)
function asCanBeAscendant(entity) {
  return asChance(entity) > 0
}

// mod が自分で抽選する種類か(mod の canBeAscendant)。こちらの抽選に替えるため、mod の抽選を止める対象
function asModCanBeAscendant(entity) {
  return $AsModConfig.mobs().canBeAscendant.contains($AsClassification.entityTypeId(entity))
}

// ボスバーを作った精鋭(UUID の文字列 → mob)。/reload や再起動で空になるので、見つからないときは読み込まれている mob から探す
var asTracked = {}

// 【古い】ServerLevel.getEntity(UUID) で探した → KubeJS(Rhino)が getEntity(int) の方を選び「Cannot convert <UUID> to int」で
//   毎回失敗し、ボスバーが一つも片付かなかった(2026-11-30 ユーザーの報告)。UUID を引数に取るメソッドは使わない
// 読み込まれている全部の mob の索引(UUID の文字列 → mob)。必要なときだけ、10 tick に 1 回まで作る
function asBuildIndex(server) {
  var index = {}
  var levels = server.getAllLevels().iterator()
  while (levels.hasNext()) {
    var entities = levels.next().getAllEntities().iterator()
    while (entities.hasNext()) {
      var entity = entities.next()
      if (entity instanceof $AsLivingEntity) index[asUuid(entity)] = entity
    }
  }
  return index
}

// UUID の文字列から読み込まれている mob を探す。lookup.index は最初に要ったときに作る
function asFindEntity(server, uuidText, lookup) {
  var tracked = asTracked[uuidText]
  if (tracked != null && !tracked.isRemoved()) return tracked
  delete asTracked[uuidText]
  if (lookup.index == null) lookup.index = asBuildIndex(server)
  var found = lookup.index[uuidText]
  return found == null ? null : found
}

// 精鋭にする(mod の tryApplyAscendant の後半と同じ。ボスバーはこちらで作る)
function asMakeAscendant(server, entity) {
  entity.addTag(AS_TAG)
  entity.addTag(AS_TAG_ROLLED)
  entity.addTag(AS_TAG_MOD)
  var global = $AsModConfig.global()
  if (global.randomEffects) {
    entity.addEffect(new $AsMobEffectInstance($AsMobEffects.DAMAGE_BOOST, AS_EFFECT_TICKS, 1))
    entity.addEffect(new $AsMobEffectInstance($AsMobEffects.MOVEMENT_SPEED, AS_EFFECT_TICKS, 0))
    entity.addEffect(new $AsMobEffectInstance($AsMobEffects.DAMAGE_RESISTANCE, AS_EFFECT_TICKS, 0))
    entity.addEffect(new $AsMobEffectInstance($AsMobEffects.REGENERATION, AS_EFFECT_TICKS, 0))
  }
  var table = $AsResourceLocation.tryParse(String(global.ascendantLootTable))
  if (table != null) entity.addTag(AS_TAG_LOOT + String(table))
  asEnsureBar(server, entity)
}

// mod が前に精鋭にした mob(am_ascendant があり、こちらの印が無い)を引き継ぐ。効果は mod が付けた分がそのまま残る
function asAdopt(server, entity) {
  entity.addTag(AS_TAG)
  entity.addTag(AS_TAG_ROLLED)
  asEnsureBar(server, entity)
}

// 抽選(1 体につき 1 回)。条件は mod と同じ(確率だけ AS_CHANCES)
function asRoll(server, entity) {
  if (asHasTag(entity, AS_TAG_ROLLED)) return
  if (!asCanBeAscendant(entity)) return
  if ($AsClassification.shouldSkip(entity)) return
  var level = $AsStorage.getStoredLevel(entity)
  if (level == null) return // レベルが付いていない mob は抽選しない(付いたときにまた来る)
  entity.addTag(AS_TAG_ROLLED)
  var global = $AsModConfig.global()
  if (Number(level) < Number(global.ascendantEffectsMinLevel)) return
  if (entity.getRandom().nextDouble() >= asChance(entity)) return
  asMakeAscendant(server, entity)
}

function asOnJoinEarly(event) {
  try {
    if (!(event.getLevel() instanceof $AsServerLevel)) return
    var entity = event.getEntity()
    if (!(entity instanceof $AsLivingEntity)) return
    if (asHasTag(entity, AS_TAG_MOD)) return
    // mod が抽選するのは canBeAscendant の種類だけなので、ほかの mob には触らない
    // (表で確率 0 にした種類でも、mod の対象なら止める。精鋭にするかはこちらの表だけで決める)
    if (!asModCanBeAscendant(entity)) return
    entity.addTag(AS_TAG_MOD)
    entity.addTag(AS_TAG_BLOCK)
  } catch (e) {
    asWarn('mob の読み込み(前)', e)
  }
}

function asOnJoinLate(event) {
  try {
    var level = event.getLevel()
    if (!(level instanceof $AsServerLevel)) return
    var entity = event.getEntity()
    if (!(entity instanceof $AsLivingEntity)) return
    var server = level.getServer()
    if (asHasTag(entity, AS_TAG_BLOCK)) {
      entity.removeTag(AS_TAG_BLOCK)
      entity.removeTag(AS_TAG_MOD)
    }
    if (asHasTag(entity, AS_TAG)) {
      entity.addTag(AS_TAG_MOD)
      asEnsureBar(server, entity)
    } else if (asHasTag(entity, AS_TAG_MOD)) {
      asAdopt(server, entity)
    } else {
      asRoll(server, entity)
    }
  } catch (e) {
    asWarn('mob の読み込み(後)', e)
  }
}

// 倒されたとき: mod の処理(コマンドでの戦利品と雷)を止める
function asOnDeathEarly(event) {
  try {
    var entity = event.getEntity()
    if (asHasTag(entity, AS_TAG)) entity.removeTag(AS_TAG_MOD)
  } catch (e) {
    asWarn('倒されたとき(前)', e)
  }
}

// 倒されたとき(取り消されなかったとき): 戦利品を出して雷を落とし、ボスバーを消す
function asOnDeathLate(event) {
  try {
    var entity = event.getEntity()
    if (!asHasTag(entity, AS_TAG)) return
    var level = entity.level
    if (!(level instanceof $AsServerLevel)) return
    entity.removeTag(AS_TAG)
    var server = level.getServer()
    var table = null
    var it = entity.getTags().iterator()
    while (it.hasNext()) {
      var tag = String(it.next())
      if (tag.indexOf(AS_TAG_LOOT) === 0) table = tag.substring(AS_TAG_LOOT.length)
    }
    if (table != null && table !== '') {
      var source = server.createCommandSourceStack().withLevel(level).withSuppressedOutput()
      server.getCommands().performPrefixedCommand(source,
        'loot spawn ' + entity.getX() + ' ' + entity.getY() + ' ' + entity.getZ() + ' loot ' + table)
    }
    var bolt = AS_LIGHTNING ? $AsEntityType.LIGHTNING_BOLT.create(level) : null
    if (bolt != null) {
      // 【古い】bolt.moveTo(x, y, z) は同名のメソッドの候補があいまいで失敗することがあった(T32)。
      // KubeJS の setPosition(x, y, z) は 3 引数の候補が 1 つだけで、中で 5 引数の moveTo を呼ぶ(KubeJS 2101.7.2 の EntityKJS を javap で確認)
      bolt.setPosition(entity.getX(), entity.getY(), entity.getZ())
      level.addFreshEntity(bolt)
    }
    delete asTracked[asUuid(entity)]
    var bars = server.getCustomBossEvents()
    var bar = bars.get(asBarId(entity))
    if (bar != null) asRemoveBar(bars, bar)
  } catch (e) {
    asWarn('倒されたとき(後)', e)
  }
}

// 10 tick ごと: こちらのボスバーを更新・片付けし、mod のボスバーを消す
var asTicks = 0
function asOnTick(server) {
  if (++asTicks % AS_UPDATE_TICKS !== 0) return
  try {
    var bars = server.getCustomBossEvents()
    var list = new $AsArrayList(bars.getEvents())
    var lookup = { index: null }
    var it = list.iterator()
    while (it.hasNext()) asTickBar(server, bars, it.next(), lookup)
  } catch (e) {
    asWarn('ボスバーの更新', e)
  }
}

// ボスバー 1 本の更新・片付け。1 本で失敗しても、ほかのボスバーの処理は続ける
function asTickBar(server, bars, bar, lookup) {
  try {
    var id = bar.getTextId()
    var ns = String(id.getNamespace())
    var path = String(id.getPath())
    if (ns === AS_BAR_NS && path.indexOf(AS_BAR_PREFIX) === 0) {
      var uuidText = path.substring(AS_BAR_PREFIX.length)
      var entity = AS_UUID_RE.test(uuidText) ? asFindEntity(server, uuidText, lookup) : null
      // ボスバーを止めているときは、保存済みのバーも全部消す
      if (!AS_SHOW_BAR || entity == null || !entity.isAlive() || !asHasTag(entity, AS_TAG)) {
        delete asTracked[uuidText]
        asRemoveBar(bars, bar)
      } else {
        asUpdateBar(bar, entity)
      }
    } else if (ns === 'minecraft' && path.indexOf(AS_MOD_BAR_PREFIX) === 0) {
      // mod のボスバー(am_ のあとが UUID のものだけ。ほかの名前のボスバーには触らない)
      var modUuidText = path.substring(AS_MOD_BAR_PREFIX.length)
      if (!AS_UUID_RE.test(modUuidText)) return
      var modEntity = asFindEntity(server, modUuidText, lookup)
      asRemoveBar(bars, bar)
      if (modEntity != null && modEntity.isAlive() && asHasTag(modEntity, AS_TAG_MOD) &&
          !asHasTag(modEntity, AS_TAG)) asAdopt(server, modEntity)
    }
  } catch (e) {
    // 直せないボスバーが残り続けて毎回失敗しないよう、消す
    asWarn('ボスバー 1 本の更新', e, String(bar.getTextId()))
    try { asRemoveBar(bars, bar) } catch (e2) { }
  }
}

NativeEvents.onEvent($AsEventPriority.HIGH, $AsEntityJoinLevelEvent, event => asOnJoinEarly(event))
NativeEvents.onEvent($AsEventPriority.LOW, $AsEntityJoinLevelEvent, event => asOnJoinLate(event))
NativeEvents.onEvent($AsEventPriority.HIGH, $AsLivingDeathEvent, event => asOnDeathEarly(event))
NativeEvents.onEvent($AsEventPriority.LOWEST, $AsLivingDeathEvent, event => asOnDeathLate(event))
ServerEvents.tick(event => asOnTick(event.server))
