// 血の月のイベント: 敵を倒してバーを減らし、0 になったら領主が現れる (claude4、T55)
// ユーザーの決定 (2026-12-10、攻略チャート第 5 版の「真夜中に領主が湧く」から変更):
//   - 血の月(超血の月)が始まるとボスバーが出る。血の月の間にプレイヤーが倒した敵対 mob の数で減る(いつ湧いた敵でも数える。
//     召喚獣など、持ち主がプレイヤーの物が倒しても数える)
//   - 必要な数 = BE_BASE_KILLS + オーバーワールドにいるプレイヤー 1 人につき BE_KILLS_PER_PLAYER(始まったときの人数で決める)
//   - 0 になると、最後の 1 体を倒した人から 20〜30 ブロック離れた地上に、カボチャ頭の領主が現れる。
//     知らせ方は Apotheosis のボスと同じ光の柱と効果音(BossSpawnPayload)、色付きの発光、ホットバーの上の「○○が現れた！」(座標・方角は出さない)
//   - 領主を倒すと、その場で血の月が終わる(敵の大量湧きが止まる。夜は続く)。夜明けまでに倒せなければ失敗で、領主は消える
//   - 超血の月(T4 で紅蝕の角笛、T5 から自然にも)は強化版の領主: 体力 ×2・攻撃 ×1.5、カボチャ頭の騎士を 2 体連れる。
//     色は血の月が紫・超血の月が赤(発光・バー。2026-12-10 ユーザーの希望で入れ替えた)。光の柱は Apotheosis のレア度の色なので
//     血の月がエピック(紫)、超血の月がミシック(橙。赤のレア度は無い)
//   - 段の条件(gauntabilities 1.17.0〜、config/gauntabilities/world_tier.json の blood_lord・super_blood_lord): 領主の形がすべて倒れたとき、
//     今の段が条件の段と同じなら `/worldtier grant <id>` で満たす
// 領主の形態変化(born_in_chaos 1.7.6 の procedures を javap で確認、2026-12-10):
//   騎乗した領主(lord_pumpkinhead)は体力 30 以下で消え、領主の馬(lords_felsteed)と馬から降りた領主(lord_pumpkinhead_withouta_horse)が出る。
//   馬から降りた領主は体力 20 以下で消え、首なしの領主(lord_the_headless)と領主の頭(lord_pumpkinhead_head)の 2 体に分かれる。
//   前の形は discard で消える(死なない)。新しい形には印・光・チームと強化を付け直し(下の EntityEvents.spawned)、印の付いた形が全部倒れたら倒した扱い
// 【古い】最初の版はエンティティに条件のタグ gaunt.blood_lord を付け、形のどれか 1 つが倒れたら倒した扱いにしていたので、
//   首なしの領主か頭の片方を倒しただけで血の月が終わった。光も発光の効果で付けていて、形態変化の後に消えた(2026-12-10 ユーザーの確認)
// 血の月かどうか・時刻の取り方は blood_moon.js と同じ(別のファイルの関数には頼らず、ここに持つ。変数名の Be はぶつからないようにするため)
const $BeEC = Java.loadClass('dev.corgitaco.enhancedcelestials.EnhancedCelestials')
const $BeECRegistry = Java.loadClass('dev.corgitaco.enhancedcelestials.api.EnhancedCelestialsRegistry')
const $BeResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')
const $BeResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
const $BeEnemy = Java.loadClass('net.minecraft.world.entity.monster.Enemy')
const $BePlayer = Java.loadClass('net.minecraft.world.entity.player.Player')
const $BeServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')
const $BeHeightmapTypes = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
const $BeBlockPos = Java.loadClass('net.minecraft.core.BlockPos')
const $BeUUID = Java.loadClass('java.util.UUID')

const BE_BASE_KILLS = 40
const BE_KILLS_PER_PLAYER = 20
const BE_SPAWN_MIN = 20 // 領主が現れる距離(ブロック、最後に倒した人から)
const BE_SPAWN_MAX = 30
const BE_TRANSFORM_RADIUS = 48 // 領主が別のエンティティに変わったと見なす範囲(ブロック)
const BE_BAR = 'claude4:blood_moon'
const BE_TICK_INTERVAL = 10
const BE_NIGHT_START = 13000
const BE_NIGHT_END = 23000
const BE_DAY_LENGTH = 24000

const BE_BLOOD = 'enhancedcelestials:blood_moon'
const BE_SUPER = 'enhancedcelestials:super_blood_moon'
const BE_LORD_TYPES = ['born_in_chaos_v1:lord_pumpkinhead', 'born_in_chaos_v1:lord_pumpkinhead_withouta_horse',
  'born_in_chaos_v1:lord_the_headless', 'born_in_chaos_v1:lord_pumpkinhead_head']
const BE_KIND = {}
BE_KIND[BE_BLOOD] = {
  condId: 'blood_lord', condTier: 3, team: 'claude4_blood_lord', teamColor: 'dark_purple', barColor: 'purple', barKey: 'kubejs.blood_moon.bar.count', formKey: 'kubejs.blood_moon.form_name',
  rarity: 'apotheosis:epic', appearKey: 'kubejs.blood_moon.lord_appeared', guards: 0, healthMul: 0, attackMul: 0,
}
BE_KIND[BE_SUPER] = {
  condId: 'super_blood_lord', condTier: 4, team: 'claude4_super_blood_lord', teamColor: 'red', barColor: 'red', barKey: 'kubejs.blood_moon.bar.count_super', formKey: 'kubejs.blood_moon.form_name_super',
  rarity: 'apotheosis:mythic', appearKey: 'kubejs.blood_moon.super_lord_appeared', guards: 2, healthMul: 1.0, attackMul: 0.5,
}
// 形のバー: 首なしの領主だけ mod のバーが無く、他の形の mod のバーは名前がどれも同じ(javap・翻訳で確認)。こちらで形ごとにバーを出す(beUpdateLordBars)
const BE_LORD_BAR_PREFIX = 'claude4:blood_lord_'
const BE_GUARD_TYPE = 'born_in_chaos_v1:sir_pumpkinhead'
const BE_TAG_LORD = 'claude4_blood_lord'        // このイベントで出した領主の印(段の条件のタグとは別)
const BE_TAG_GUARD = 'claude4_blood_lord_guard' // 取り巻きの印

// サーバーの永続データのキー
const BE_K_PHASE = 'claude4BmPhase'     // '' / count(倒している)/ boss(領主が出ている)/ done(倒した。夜が明けたら '' に戻す)
const BE_K_EVENT = 'claude4BmEventId'
const BE_K_KILLS = 'claude4BmKills'
const BE_K_REQUIRED = 'claude4BmRequired'
const BE_K_LORD = 'claude4BmLordUuid' // 出ている領主の形の UUID(カンマ区切り)
const BE_K_LORD_BARS = 'claude4BmLordBars' // こちらで出した形のバーの ID(カンマ区切り)
const BE_K_LORD_X = 'claude4BmLordX'
const BE_K_LORD_Z = 'claude4BmLordZ'
const BE_K_BAR_REMOVE = 'claude4BmBarRemoveAt' // 【古い】前の版で使った。beReset で消すだけ

function beTime(level) {
  var dayTime = Number(level.getDayTime())
  return { day: Math.floor(dayTime / BE_DAY_LENGTH), tod: dayTime % BE_DAY_LENGTH }
}

function beCurrentEvent(level) {
  var forecast = $BeEC.lunarForecastWorldData(level)
  if (!forecast.isPresent()) return null
  var key = forecast.get().currentLunarEventHolder().unwrapKey()
  return key.isPresent() ? String(key.get().location()) : null
}

// level.dimension() は KubeJS から関数として呼べなかった(「Cannot call property dimension ... it is "object"」、2026-12-10)。
// KubeJS の getDimension(ResourceLocation)を使う
function beIsOverworld(level) {
  try {
    return String(level.getDimension()) === 'minecraft:overworld'
  } catch (e) {
    return String(level.dimension.location()) === 'minecraft:overworld'
  }
}

function beRun(server, command) {
  try {
    return server.runCommandSilent(command)
  } catch (e) {
    console.warn('blood_moon_event: command failed: ' + command + ': ' + e)
    return 0
  }
}

function beOverworldPlayers(server) {
  var list = []
  server.overworld().getPlayers(p => true).forEach(p => {
    if (!p.isSpectator()) list.push(p)
  })
  return list
}

// バーの名前(翻訳キーと引数)。クライアントの言語で表示される
function beBarName(key, args, color) {
  var text = { translate: key, color: color }
  if (args != null) text['with'] = args
  return JSON.stringify(text)
}

function beBarUpdate(server) {
  var data = server.persistentData
  var required = Number(data.getInt(BE_K_REQUIRED))
  var left = Math.max(0, required - Number(data.getInt(BE_K_KILLS)))
  var kind = BE_KIND[String(data.getString(BE_K_EVENT))]
  beRun(server, 'bossbar set ' + BE_BAR + ' value ' + left)
  beRun(server, 'bossbar set ' + BE_BAR + ' name ' + beBarName(kind.barKey, [String(left)], 'dark_red'))
}

function beBarPlayers(server) {
  // distance を付けると、実行したディメンション(オーバーワールド)にいる人だけになる
  beRun(server, 'execute in minecraft:overworld positioned 0 0 0 run bossbar set ' + BE_BAR + ' players @a[distance=0..]')
}

function beStart(server, eventId) {
  var data = server.persistentData
  var kind = BE_KIND[eventId]
  var required = BE_BASE_KILLS + BE_KILLS_PER_PLAYER * Math.max(1, beOverworldPlayers(server).length)
  data.putString(BE_K_PHASE, 'count')
  data.putString(BE_K_EVENT, eventId)
  data.putInt(BE_K_KILLS, 0)
  data.putInt(BE_K_REQUIRED, required)
  data.remove(BE_K_LORD)
  data.remove(BE_K_BAR_REMOVE)
  beRun(server, 'bossbar remove ' + BE_BAR)
  beRun(server, 'bossbar add ' + BE_BAR + ' ' + beBarName(kind.barKey, [String(required)], 'dark_red'))
  beRun(server, 'bossbar set ' + BE_BAR + ' color ' + kind.barColor)
  beRun(server, 'bossbar set ' + BE_BAR + ' style notched_10')
  beRun(server, 'bossbar set ' + BE_BAR + ' max ' + required)
  beRun(server, 'bossbar set ' + BE_BAR + ' value ' + required)
  beBarPlayers(server)
  console.info('blood_moon_event: started for ' + eventId + ', ' + required + ' kills needed')
}

function beRemoveLordBars(server) {
  var raw = String(server.persistentData.getString(BE_K_LORD_BARS))
  if (raw !== '') raw.split(',').forEach(id => beRun(server, 'bossbar remove ' + id))
  server.persistentData.remove(BE_K_LORD_BARS)
  beBarLords = []
  beBarLast = {}
}

function beReset(server) {
  beRemoveLordBars(server)
  var data = server.persistentData;
  [BE_K_PHASE, BE_K_EVENT, BE_K_KILLS, BE_K_REQUIRED, BE_K_LORD, BE_K_LORD_X, BE_K_LORD_Z, BE_K_BAR_REMOVE].forEach(k => data.remove(k))
  beRun(server, 'bossbar remove ' + BE_BAR)
}

function beTell(server, component) {
  beOverworldPlayers(server).forEach(p => p.setStatusMessage(component))
}

// 夜明けまでに倒せなかった: 領主と取り巻きを消す(読み込まれていない物は、次に読み込まれたときに下の spawned で消す)
function beFail(server) {
  var data = server.persistentData
  var phase = String(data.getString(BE_K_PHASE))
  var overworld = server.overworld()
  if (phase === 'boss') {
    overworld.getEntities().forEach(e => {
      if (e.getTags().contains(BE_TAG_LORD) || e.getTags().contains(BE_TAG_GUARD)) e.discard()
    })
    beTell(server, Text.darkRed(Text.translatable('kubejs.blood_moon.lord_left')))
  } else if (phase === 'count') {
    beTell(server, Text.darkRed(Text.translatable('kubejs.blood_moon.ended')))
  }
  console.info('blood_moon_event: ended without defeating the lord (phase ' + phase + ')')
  beReset(server)
}

// 地上の位置(最後に倒した人から BE_SPAWN_MIN〜MAX ブロック、向きはランダム)
function beSpawnPos(level, player) {
  var angle = Math.random() * Math.PI * 2
  var dist = BE_SPAWN_MIN + Math.random() * (BE_SPAWN_MAX - BE_SPAWN_MIN)
  var x = Math.floor(Number(player.getX()) + Math.cos(angle) * dist)
  var z = Math.floor(Number(player.getZ()) + Math.sin(angle) * dist)
  var y = Number(level.getHeight($BeHeightmapTypes.MOTION_BLOCKING_NO_LEAVES, x, z))
  return { x: x + 0.5, y: y, z: z + 0.5 }
}

// 光の柱と効果音(Apotheosis のボスの出現と同じ通知を、オーバーワールドの全員に送る)
function beBeam(server, pos, rarityId) {
  try {
    var $Payload = Java.loadClass('dev.shadowsoffire.apotheosis.net.BossSpawnPayload')
    var $Rarities = Java.loadClass('dev.shadowsoffire.apotheosis.loot.RarityRegistry')
    var $PacketDistributor = Java.loadClass('net.neoforged.neoforge.network.PacketDistributor')
    var payload = new $Payload(new $BeBlockPos(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)),
      $Rarities.INSTANCE.holder($BeResourceLocation.parse(rarityId)))
    beOverworldPlayers(server).forEach(p => $PacketDistributor.sendToPlayer(p, payload))
  } catch (e) {
    console.warn('blood_moon_event: failed to send the beam: ' + e)
  }
}

function beLordUuids(server) {
  var raw = String(server.persistentData.getString(BE_K_LORD))
  return raw === '' ? [] : raw.split(',')
}

function beSetLordUuids(server, list) {
  server.persistentData.putString(BE_K_LORD, list.join(','))
}

// 出ている領主の形(読み込まれていて生きている物)。印のタグで探す
// 【古い】最初は記録した UUID から level.getEntity(UUID) で探していたが、分裂した後の形が見つからず、
//   片方を倒しただけで終わった(2026-12-10 ユーザーの確認。KubeJS から getEntity の別の形が呼ばれたと見られる)
function beAliveLords(server) {
  var alive = []
  server.overworld().getEntities().forEach(e => {
    if (e.isAlive() && e.getTags().contains(BE_TAG_LORD)) alive.push(e)
  })
  return alive
}

// 領主の形として記録する(spawn の前に呼ぶ。spawned の「記録に無い領主は消す」に当たらないように)
function beTrackLord(server, entity) {
  entity.addTag(BE_TAG_LORD)
  var list = beLordUuids(server)
  var uuid = String(entity.getStringUuid())
  if (list.indexOf(uuid) < 0) list.push(uuid)
  beSetLordUuids(server, list)
}

// 光・チーム・強化を付ける(ワールドに入った後に呼ぶ)
function beDecorateLord(server, entity, kind) {
  var uuid = String(entity.getStringUuid())
  beGlow(server, uuid)
  beRun(server, 'team add ' + kind.team)
  beRun(server, 'team modify ' + kind.team + ' color ' + kind.teamColor)
  beRun(server, 'team join ' + kind.team + ' ' + uuid)
  beRun(server, 'data merge entity ' + uuid + ' {PersistenceRequired:1b}')
  if (kind.healthMul > 0) {
    beRun(server, 'attribute ' + uuid + ' minecraft:generic.max_health modifier add kubejs:super_blood_lord_health ' + kind.healthMul + ' add_multiplied_base')
    beRun(server, 'attribute ' + uuid + ' minecraft:generic.attack_damage modifier add kubejs:super_blood_lord_attack ' + kind.attackMul + ' add_multiplied_base')
    entity.setHealth(entity.getMaxHealth())
  }
  var data = server.persistentData
  data.putDouble(BE_K_LORD_X, Number(entity.getX()))
  data.putDouble(BE_K_LORD_Z, Number(entity.getZ()))
}

// setGlowingTag は KubeJS から呼べなかった(「Cannot find function setGlowingTag」、2026-12-10)。NBT の Glowing で付ける
function beGlow(server, uuid) {
  beRun(server, 'data merge entity ' + uuid + ' {Glowing:1b}')
}

function beLordBarId(uuid) {
  return BE_LORD_BAR_PREFIX + uuid.substring(0, 8)
}

// 形ごとのバー(名前は形に合わせる。分裂したら 2 本)。生きている形に合わせて作り、体力を追い、倒れた・消えた形のバーは消す
// mod 自身のバー(緑、どの形も「カボチャ頭の領主」)は KubeJS からは消せないので、そのまま出る
function beUpdateLordBars(server, alive, kind) {
  var data = server.persistentData
  var raw = String(data.getString(BE_K_LORD_BARS))
  var old = raw === '' ? [] : raw.split(',')
  var keep = []
  alive.forEach(e => {
    var bar = beLordBarId(String(e.getStringUuid()))
    if (old.indexOf(bar) < 0) {
      var form = String(e.getEncodeId()).replace(':', '.')
      var name = { translate: kind.formKey, 'with': [{ translate: 'kubejs.blood_moon.form.' + form }] }
      beRun(server, 'bossbar add ' + bar + ' ' + JSON.stringify(name))
      beRun(server, 'bossbar set ' + bar + ' color ' + kind.barColor)
    }
    keep.push(bar)
    beBarLast[bar] = -1 // 次の tick で値を送り直す
    beRun(server, 'bossbar set ' + bar + ' max ' + Math.max(1, Math.ceil(Number(e.getMaxHealth()))))
    beRun(server, 'execute in minecraft:overworld positioned 0 0 0 run bossbar set ' + bar + ' players @a[distance=0..]')
  })
  old.forEach(bar => { if (keep.indexOf(bar) < 0) beRun(server, 'bossbar remove ' + bar) })
  data.putString(BE_K_LORD_BARS, keep.join(','))
  beBarLords = alive
}

// 形のバーの体力は毎 tick 追う(0.5 秒ごとだとカクカクした、2026-12-10 ユーザーの確認)。形の一覧は 0.5 秒ごとの探索の結果を使い、値が変わったときだけ送る
var beBarLords = []
var beBarLast = {}
function beTickLordBars(server) {
  beBarLords.forEach(e => {
    if (!e.isAlive()) return
    var bar = beLordBarId(String(e.getStringUuid()))
    var hp = Math.ceil(Number(e.getHealth()))
    if (beBarLast[bar] === hp) return
    beBarLast[bar] = hp
    beRun(server, 'bossbar set ' + bar + ' value ' + hp)
  })
}

function beSpawnLord(server, player) {
  var data = server.persistentData
  var eventId = String(data.getString(BE_K_EVENT))
  var kind = BE_KIND[eventId]
  var level = server.overworld()
  var pos = beSpawnPos(level, player)
  data.putString(BE_K_PHASE, 'boss') // spawn より先に(spawned の「イベント中でない領主は消す」に当たらないように)
  beSetLordUuids(server, [])
  var lord = level.createEntity(BE_LORD_TYPES[0])
  lord.setPosition(pos.x, pos.y, pos.z)
  beTrackLord(server, lord)
  lord.spawn()
  beDecorateLord(server, lord, kind)
  for (var i = 0; i < kind.guards; i++) {
    var guard = level.createEntity(BE_GUARD_TYPE)
    guard.setPosition(pos.x + (i === 0 ? 2 : -2), pos.y, pos.z + 1)
    guard.addTag(BE_TAG_GUARD)
    guard.spawn()
  }
  // 倒した数のバーは消す。領主は自分のボスバーを持っている(ユーザーの決定 2026-12-10)
  beRun(server, 'bossbar remove ' + BE_BAR)
  beBeam(server, pos, kind.rarity)
  beTell(server, Text.red(Text.translatable(kind.appearKey, Text.translatable('entity.' + BE_LORD_TYPES[0].replace(':', '.')))))
  console.info('blood_moon_event: lord spawned at ' + Math.floor(pos.x) + ',' + Math.floor(pos.y) + ',' + Math.floor(pos.z) + ' (' + eventId + ')')
}

// 今のワールドティア(gauntabilities)。読めなければ -1
function beTier(server) {
  try {
    return Number(Java.loadClass('gauntabilities.tier.TierData').get(server).tier())
  } catch (e) {
    return -1
  }
}

// 領主の形がすべて倒れた: 段の条件を満たし、血の月をその場で終わらせる
function beClear(server) {
  var data = server.persistentData
  var kind = BE_KIND[String(data.getString(BE_K_EVENT))]
  data.putString(BE_K_PHASE, 'done')
  beRemoveLordBars(server)
  if (kind != null && beTier(server) === kind.condTier) beRun(server, 'worldtier grant ' + kind.condId)
  try {
    var forecast = $BeEC.lunarForecastWorldData(server.overworld())
    if (forecast.isPresent()) {
      forecast.get().removeFromForecastIf(instance => {
        var id = String(instance.getLunarEventKey().location())
        return id === BE_BLOOD || id === BE_SUPER
      })
      forecast.get().setLunarEvent($BeResourceKey.create($BeECRegistry.LUNAR_EVENT_KEY, $BeResourceLocation.parse('enhancedcelestials:default')))
    }
  } catch (e) {
    console.warn('blood_moon_event: failed to end the lunar event: ' + e)
  }
  server.getPlayerList().broadcastSystemMessage(Text.gold(Text.translatable('kubejs.blood_moon.cleared')), false)
  console.info('blood_moon_event: all forms of the lord defeated, blood moon ended')
}

// 倒した敵のとどめを刺したプレイヤー(召喚獣などは持ち主)。いなければ null
function beCreditedPlayer(source) {
  try {
    var p = source.getPlayer()
    if (p != null) return p
  } catch (e) { }
  try {
    var actual = source.getActual()
    if (actual == null) return null
    var owner = null
    try { owner = actual.getOwner() } catch (e) { }
    if (owner == null) {
      try { owner = actual.getSummoner() } catch (e) { }
    }
    if (owner instanceof $BePlayer) return owner
  } catch (e) { }
  return null
}

EntityEvents.death(event => {
  var entity = event.entity
  var server = event.server
  if (server == null || entity.level.isClientSide()) return
  if (!beIsOverworld(entity.level)) return
  var data = server.persistentData
  var phase = String(data.getString(BE_K_PHASE))
  if (phase === 'boss' && entity.getTags().contains(BE_TAG_LORD)) {
    // 倒れた形を記録から外し、生きている形が残っていなければ倒した扱い(死んだ形はこの時点ではまだ isAlive が true のことがあるので 1 tick 後に見る)
    var dead = String(entity.getStringUuid())
    beSetLordUuids(server, beLordUuids(server).filter(u => u !== dead))
    server.scheduleInTicks(2, () => {
      if (String(server.persistentData.getString(BE_K_PHASE)) !== 'boss') return
      var left = beAliveLords(server).filter(e => String(e.getStringUuid()) !== dead)
      console.info('blood_moon_event: a form of the lord fell, ' + left.length + ' left')
      if (left.length === 0) beClear(server)
    })
    return
  }
  if (phase !== 'count') return
  if (!(entity instanceof $BeEnemy) || entity instanceof $BePlayer) return
  var player = beCreditedPlayer(event.source)
  if (player == null) return
  var kills = Number(data.getInt(BE_K_KILLS)) + 1
  data.putInt(BE_K_KILLS, kills)
  if (kills >= Number(data.getInt(BE_K_REQUIRED))) beSpawnLord(server, player)
  else beBarUpdate(server)
})

// 領主が別のエンティティに変わったとき(馬から降りるなど)、新しい方に印と光を付け直す。
// 夜明けで消した領主・取り巻きが、後で読み込まれたときも消す
BE_LORD_TYPES.concat([BE_GUARD_TYPE]).forEach(type => {
  EntityEvents.spawned(type, event => {
    var entity = event.entity
    var server = event.server
    if (server == null) return
    var data = server.persistentData
    var phase = String(data.getString(BE_K_PHASE))
    var tags = entity.getTags()
    if (tags.contains(BE_TAG_GUARD)) {
      if (phase !== 'boss') event.cancel()
      return
    }
    if (tags.contains(BE_TAG_LORD)) {
      // 前の夜の領主(読み込まれていなかった物)は消す
      if (phase !== 'boss' || beLordUuids(server).indexOf(String(entity.getStringUuid())) < 0) event.cancel()
      return
    }
    if (phase !== 'boss' || type === BE_GUARD_TYPE) return
    if (!beIsOverworld(entity.level)) return
    var dx = Number(entity.getX()) - Number(data.getDouble(BE_K_LORD_X))
    var dz = Number(entity.getZ()) - Number(data.getDouble(BE_K_LORD_Z))
    if (dx * dx + dz * dz > BE_TRANSFORM_RADIUS * BE_TRANSFORM_RADIUS) return
    var kind = BE_KIND[String(data.getString(BE_K_EVENT))]
    if (kind == null) return
    beTrackLord(server, entity)
    server.scheduleInTicks(1, () => {
      try {
        beDecorateLord(server, entity, kind)
        console.info('blood_moon_event: re-marked the lord after it changed into ' + type)
      } catch (e) {
        console.warn('blood_moon_event: failed to re-mark the lord: ' + e)
      }
    })
  })
})

var beTickWarned = false
ServerEvents.tick(event => {
  var server = event.server
  if (Number(server.getTickCount()) % BE_TICK_INTERVAL !== 0) {
    if (beBarLords.length > 0) {
      try { beTickLordBars(server) } catch (e) { }
    }
    return
  }
  try {
    var data = server.persistentData
    var phase = String(data.getString(BE_K_PHASE))
    var overworld = server.overworld()
    var time = beTime(overworld)
    var night = time.tod >= BE_NIGHT_START && time.tod < BE_NIGHT_END
    var current = beCurrentEvent(overworld)
    var bloody = current === BE_BLOOD || current === BE_SUPER
    if (phase === '') {
      if (night && bloody) beStart(server, current)
      return
    }
    if (phase === 'done') {
      if (!night) beReset(server)
      return
    }
    // count / boss
    if (!night || !bloody) {
      beFail(server)
      return
    }
    if (phase === 'count') beBarPlayers(server)
    if (phase === 'boss') {
      // 光を保つ(Born in Chaos が形態変化などで発光を消すことがあるため)。位置は形態変化の判定に使う
      var alive = beAliveLords(server)
      alive.forEach(e => beGlow(server, String(e.getStringUuid())))
      beUpdateLordBars(server, alive, BE_KIND[String(data.getString(BE_K_EVENT))])
      beTickLordBars(server)
      if (alive.length > 0) {
        data.putDouble(BE_K_LORD_X, Number(alive[0].getX()))
        data.putDouble(BE_K_LORD_Z, Number(alive[0].getZ()))
      }
    }
  } catch (e) {
    if (!beTickWarned) console.warn('blood_moon_event: tick failed (shown once): ' + e)
    beTickWarned = true
  }
})

// Born in Chaos の元の召喚(地獄のカボチャのブロックに変質の霊薬を使う)を止める。領主は血の月のイベントでだけ出す
;const BE_ELIXIR = 'born_in_chaos_v1:transmuting_elixir'
function beCountItem(player, id) {
  var n = 0
  var inv = player.getInventory()
  for (var i = 0; i < inv.getContainerSize(); i++) {
    var st = inv.getItem(i)
    if (!st.isEmpty() && String(st.id) === id) n += Number(st.getCount())
  }
  return n
}
;['born_in_chaos_v1:infernal_evil_pumpkin', 'born_in_chaos_v1:infernal_evil_pumpkin_s'].forEach(block => {
  BlockEvents.rightClicked(block, event => {
    if (String(event.item.id) !== 'born_in_chaos_v1:transmuting_elixir') return
    var player = event.player
    player.setStatusMessage(Text.darkRed(Text.translatable('kubejs.blood_moon.summon_disabled')))
    event.cancel()
    // 取り消しても Born in Chaos が霊薬を消費する(2026-12-10 ユーザーの確認)。次の tick に手持ちが減っていたら 1 個返す
    if (player.isCreative()) return
    var before = beCountItem(player, BE_ELIXIR)
    event.server.scheduleInTicks(1, () => {
      if (beCountItem(player, BE_ELIXIR) < before) player.give(Item.of(BE_ELIXIR))
    })
  })
})

// 試す用(OP だけ): /bloodmoonevent skip で、あと 1 体倒せば領主が出る所まで進める。/bloodmoonevent status で今の状態を出す
ServerEvents.commandRegistry(event => {
  var Commands = event.commands
  event.register(Commands.literal('bloodmoonevent').requires(src => src.hasPermission(2))
    .then(Commands.literal('skip').executes(ctx => {
      var server = ctx.getSource().getServer()
      var data = server.persistentData
      if (String(data.getString(BE_K_PHASE)) !== 'count') {
        ctx.getSource().sendFailure(Text.of('血の月のイベント中(敵を倒している段階)ではありません'))
        return 0
      }
      data.putInt(BE_K_KILLS, Number(data.getInt(BE_K_REQUIRED)) - 1)
      beBarUpdate(server)
      ctx.getSource().sendSystemMessage(Text.of('あと 1 体で領主が出ます'))
      return 1
    }))
    .then(Commands.literal('status').executes(ctx => {
      var data = ctx.getSource().getServer().persistentData
      ctx.getSource().sendSystemMessage(Text.of('phase=' + data.getString(BE_K_PHASE) + ' event=' + data.getString(BE_K_EVENT) +
        ' kills=' + data.getInt(BE_K_KILLS) + '/' + data.getInt(BE_K_REQUIRED) + ' lord=' + data.getString(BE_K_LORD)))
      return 1
    })))
})
