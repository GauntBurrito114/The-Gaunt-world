// 血の月・超血の月を角笛で呼ぶ仕組み (claude4)
// ユーザーの決定 (2026-10-04):
//   - 血の月・超血の月は自然発生させない(data/enhancedcelestials/.../lunar/event/ で確率を 0 にしている)
//   - 角笛はいつでも吹ける。吹いてもすぐには始まらず、次に来る夜が血の月になる
//     (昼に吹けばその日の夜、夜に吹けば翌日の夜)。角笛は吹くと消える
//   - 吹いてから血の月が始まるまで、ベッドなどで寝られない(始まった後は Enhanced Celestials 自身が寝るのを止める)
//   - 血の月が始まる瞬間に雨や雷を止める
//   - 血の月の間にプレイヤーが倒した敵が限定素材を落とす。血の月は中盤、超血の月は終盤の試練で、1 回乗り切れば足りる量
// アイテムの登録は startup_scripts/blood_moon_items.js
// T55 (2026-12-10 ユーザーの決定、ワールドティア T53 に合わせて):
//   - 血月の角笛は T3 から、紅蝕の角笛は T4 から吹ける(段は gauntabilities の TierData。読めなければ制限しない)
//   - T4 から血の月が一晩 BM_NATURAL_BLOOD の確率で、T5 から超血の月が BM_NATURAL_SUPER の確率で自然にも起きる
//     (Enhanced Celestials の自然発生は確率 0 のまま。ここで夜の始めに抽選し、角笛と同じ予約の仕組みで起こす)
//   - 血の月の間の「敵を倒してバーを減らす → 領主」は blood_moon_event.js
//
// Enhanced Celestials の setLunarEvent は、昼に呼ぶと時刻をその日の夜まで進めてしまう。
// そこで角笛では「予約」をサーバーの永続データに残し、予約した夜が来た瞬間(夜のうち)に setLunarEvent を呼ぶ。
// 「予約した夜」は日数では決めない。夜に吹いたら「一度昼を見るまで待つ」印を付け、印が無いときに夜になったら起こす。
// 【古い】前は「何日目の夜」を予約していたが、/time set は日数ごと時刻を上書きする(例: 2 日目に /time set 13000 → 0 日目の夜)ので、
//   予約した日が来なくなり、角笛も「すでに吹かれている」で吹けなくなった(2026-11-30 ユーザーの報告、ログで確認)
// 変数名に Bm を付けているのは、同じサーバースクリプト同士で名前がぶつからないようにするため
const $BmEC = Java.loadClass('dev.corgitaco.enhancedcelestials.EnhancedCelestials')
const $BmECRegistry = Java.loadClass('dev.corgitaco.enhancedcelestials.api.EnhancedCelestialsRegistry')
const $BmResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')
const $BmResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
const $BmEnemy = Java.loadClass('net.minecraft.world.entity.monster.Enemy')
const $BmUseItemFinish = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Finish')
const $BmServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')
const $BmCanPlayerSleepEvent = Java.loadClass('net.neoforged.neoforge.event.entity.player.CanPlayerSleepEvent')
const $BmBedSleepingProblem = Java.loadClass('net.minecraft.world.entity.player.Player$BedSleepingProblem')

const BM_DAY_LENGTH = 24000   // Enhanced Celestials のオーバーワールドの day_length
const BM_NIGHT_START = 13000  // 夜の始まり(1 日の中の tick)
const BM_NIGHT_END = 23000    // 夜の終わり
const BM_CLEAR_WEATHER = 12000 // 血の月を起こすときに晴れにする長さ(tick)。1 晩を超える長さ

// 角笛 -> 呼ぶ出来事
const BM_BLOOD_MOON = 'enhancedcelestials:blood_moon'
const BM_SUPER_BLOOD_MOON = 'enhancedcelestials:super_blood_moon'
// messageKey の後ろに .tonight / .next_night を付けたものがお知らせ(文面はユーザーの決定、2026-10-04)
const BM_HORNS = [
  { horn: 'kubejs:blood_moon_horn', event: BM_BLOOD_MOON, messageKey: 'kubejs.blood_moon.scheduled.blood_moon', minTier: 3 },
  { horn: 'kubejs:crimson_eclipse_horn', event: BM_SUPER_BLOOD_MOON, messageKey: 'kubejs.blood_moon.scheduled.super_blood_moon', minTier: 4 },
]
const BM_NATURAL_BLOOD = 0.10 // T4 から、一晩あたり(ユーザーの決定 2026-12-10)
const BM_NATURAL_SUPER = 0.05 // T5 から、一晩あたり。先に抽選する
const BM_KEY_ROLLED_DAY = 'claude4BloodMoonRolledDay' // 自然発生を抽選した日(同じ夜に 2 回抽選しない)

// 今のワールドティア(gauntabilities)。読めなければ 99(制限しない)
var bmTierClass = null
function bmTier(server) {
  try {
    if (bmTierClass == null) bmTierClass = Java.loadClass('gauntabilities.tier.TierData')
    return Number(bmTierClass.get(server).tier())
  } catch (e) {
    return 99
  }
}
const BM_HORN_COOLDOWN = 20 // 吹き切った後、その角笛を次に吹けるまでの待ち時間(tick)。ユーザーの希望で約 1 秒

// 出来事 -> 限定素材と落ちる確率(1 体ごとにそれぞれ判定する)
// 超血の月は血の月の上位なので、欠片と結晶の両方を落とす(ユーザーの決定、2026-10-04)
// ゲーム内でドロップを確かめるため一時的に 100% にしていたが、両方とも確認できたので本来の値に戻した(2026-10-04)
const BM_DROPS = {
  'enhancedcelestials:blood_moon': [
    { item: 'kubejs:blood_moon_shard', chance: 0.10 },
  ],
  'enhancedcelestials:super_blood_moon': [
    { item: 'kubejs:blood_moon_shard', chance: 0.10 },
    { item: 'kubejs:crimson_eclipse_crystal', chance: 0.05 },
  ],
}

// サーバーの永続データ(ワールドと一緒に保存される)のキー
const BM_KEY_EVENT = 'claude4BloodMoonPendingEvent'
const BM_KEY_WAIT_DAY = 'claude4BloodMoonWaitForDay' // 夜に吹いたとき、昼を一度見るまで起こさない印
// 【古い】予約した日(long)。今は使わない。残っていたら消し、次の夜に起こす
const BM_KEY_DAY_OLD = 'claude4BloodMoonTargetDay'

function bmIsNight(time) {
  return time.tod >= BM_NIGHT_START && time.tod < BM_NIGHT_END
}

function bmTime(level) {
  var dayTime = level.getDayTime()
  return { day: Math.floor(dayTime / BM_DAY_LENGTH), tod: dayTime % BM_DAY_LENGTH }
}

// 今の月の出来事の ID(例: enhancedcelestials:blood_moon)。取れなければ null
function bmCurrentEvent(level) {
  var forecast = $BmEC.lunarForecastWorldData(level)
  if (!forecast.isPresent()) return null
  var key = forecast.get().currentLunarEventHolder().unwrapKey()
  return key.isPresent() ? String(key.get().location()) : null
}

function bmIsBloodMoon(eventId) {
  return eventId != null && BM_DROPS[eventId] != null
}

function bmEventKey(eventId) {
  return $BmResourceKey.create($BmECRegistry.LUNAR_EVENT_KEY, $BmResourceLocation.parse(eventId))
}

// 角笛の音。ヤギの角笛の「憧憬」(yearn、item.goat_horn.sound.6)と同じ(ユーザーの決定、2026-10-04)
const BM_HORN_SOUND = 'minecraft:item.goat_horn.sound.6'

// 吹けないときの理由(翻訳キー)。吹けるときは null
// 紅蝕の角笛は、血の月の予約を超血の月に上書きでき、血の月の最中にも吹ける(次の夜に超血の月。ユーザーの決定、2026-10-04)
function bmRefusal(server, hornInfo) {
  if (bmTier(server) < hornInfo.minTier) return 'kubejs.blood_moon.too_early.tier' + hornInfo.minTier
  var data = server.persistentData
  if (data.contains(BM_KEY_EVENT)) {
    var pending = String(data.getString(BM_KEY_EVENT))
    var upgrade = hornInfo.event === BM_SUPER_BLOOD_MOON && pending === BM_BLOOD_MOON
    if (!upgrade) return 'kubejs.blood_moon.already_pending'
  }
  var current = bmCurrentEvent(server.overworld())
  if (current === BM_SUPER_BLOOD_MOON) return 'kubejs.blood_moon.already_active'
  if (current === BM_BLOOD_MOON && hornInfo.event === BM_BLOOD_MOON) return 'kubejs.blood_moon.already_active'
  return null
}

function bmHornInfo(itemId) {
  var found = null
  BM_HORNS.forEach(hornInfo => {
    if (hornInfo.horn === itemId) found = hornInfo
  })
  return found
}

// 右クリック: 吹けるかを確かめ、吹けるなら音を鳴らして構える(構える動作は startup_scripts の use が始める)。
// 吹けないときは理由を出して構えさせない
BM_HORNS.forEach(hornInfo => {
  ItemEvents.rightClicked(hornInfo.horn, event => {
    var player = event.player
    var server = player.getServer()
    if (server == null) return

    var refusal = bmRefusal(server, hornInfo)
    if (refusal != null) {
      player.setStatusMessage(Text.darkRed(Text.translatable(refusal)))
      event.cancel()
      return
    }
    // player.getStringUUID() は KubeJS から呼べなかった(2026-10-04)。全プレイヤーの位置でそれぞれ鳴らす(ワールド全体に響く演出)
    try {
      server.runCommandSilent('execute as @a at @s run playsound ' + BM_HORN_SOUND + ' player @s ~ ~ ~ 1 1')
    } catch (e) {
      console.warn('blood_moon: failed to play the horn sound: ' + e)
    }
    // ここでは cancel しない(cancel すると構える動作が始まらない)
  })
})

// 吹き切ったとき: 予約を残し、角笛を 1 つ減らして、全員に知らせる。途中で離したときはこのイベントが来ないので何も起きない
NativeEvents.onEvent($BmUseItemFinish, event => {
  var player = event.getEntity()
  if (!(player instanceof $BmServerPlayer)) return // クライアント側でも呼ばれるので、サーバー側だけ処理する
  var hornInfo = bmHornInfo(String(event.getItem().id))
  if (hornInfo == null) return

  var server = player.getServer()
  var refusal = bmRefusal(server, hornInfo) // 吹いている間に状況が変わった場合
  if (refusal != null) {
    player.setStatusMessage(Text.darkRed(Text.translatable(refusal)))
    return
  }

  var data = server.persistentData
  var time = bmTime(server.overworld())
  var tonight = time.tod < BM_NIGHT_START // 夜より前(昼)に吹いたら今夜。夜や明け方に吹いたら次の夜
  data.putString(BM_KEY_EVENT, hornInfo.event)
  data.remove(BM_KEY_DAY_OLD)
  if (bmIsNight(time)) data.putBoolean(BM_KEY_WAIT_DAY, true)
  else data.remove(BM_KEY_WAIT_DAY)
  if (!player.isCreative()) event.getResultStack().shrink(1)
  player.addItemCooldown(event.getItem().getItem(), BM_HORN_COOLDOWN) // KubeJS の PlayerKJS.addItemCooldown
  console.info('blood_moon: ' + hornInfo.event + ' scheduled for the ' + (tonight ? 'coming' : 'next') + ' night (now day ' + time.day + ', time ' + time.tod + ')')

  // お知らせは全プレイヤーに送る(バニラの broadcastSystemMessage)。
  // 【古い】最初は server.tell を使ったが、ゲーム内で何も表示されなかった(2026-10-04、原因は未特定)
  var messageKey = hornInfo.messageKey + (tonight ? '.tonight' : '.next_night')
  try {
    server.getPlayerList().broadcastSystemMessage(Text.darkRed(Text.translatable(messageKey)), false)
  } catch (e) {
    console.warn('blood_moon: failed to announce: ' + e)
  }
})

// 終わった血の月を Enhanced Celestials の予報から消す。
// setLunarEvent は「今日(日数)の出来事」として予報の先頭に入れ、日数が次の日に進むまで消さない。
// /time set は日数ごと時刻を上書きするので、同じ日の夜にまた来ると、角笛を吹いていないのに血の月がもう一度始まった
// (2026-11-30 ユーザーの報告。EnhancedCelestialsLunarForecastWorldData の setLunarEvent・currentLunarEventHolder を javap で確認)。
// 血の月・超血の月は自然には起きない(確率 0)ので、昼(EC が昼と見なす範囲の内側)に予報に残っていれば、角笛で起こした済みのもの
const BM_CLEANUP_INTERVAL = 20 // 調べる間隔(tick)
const BM_DAY_SAFE_END = 12000  // この時刻より前なら、EC も確実に昼と見なす(Level.isDay)

var bmCleanupWarned = false
function bmCleanupForecast(overworld) {
  var time = bmTime(overworld)
  if (time.tod >= BM_DAY_SAFE_END) return
  var forecast = $BmEC.lunarForecastWorldData(overworld)
  if (!forecast.isPresent()) return
  var found = false
  var it = forecast.get().getForecast().iterator()
  while (it.hasNext()) {
    if (bmIsBloodMoon(String(it.next().getLunarEventKey().location()))) found = true
  }
  if (!found) return
  forecast.get().removeFromForecastIf(instance => bmIsBloodMoon(String(instance.getLunarEventKey().location())))
  console.info('blood_moon: removed a finished blood moon from the forecast (day ' + time.day + ', time ' + time.tod + ')')
}

// 自然発生: 夜になったら 1 晩に 1 回だけ抽選し、当たれば今夜の予約にする(下の予約の処理がこの夜のうちに起こす)
function bmNaturalRoll(server) {
  var overworld = server.overworld()
  var time = bmTime(overworld)
  if (!bmIsNight(time)) return
  var data = server.persistentData
  if (data.contains(BM_KEY_ROLLED_DAY) && Number(data.getLong(BM_KEY_ROLLED_DAY)) === time.day) return
  data.putLong(BM_KEY_ROLLED_DAY, time.day)
  if (data.contains(BM_KEY_EVENT) || bmIsBloodMoon(bmCurrentEvent(overworld))) return
  var tier = bmTier(server)
  var eventId = null
  if (tier >= 5 && tier < 99 && Math.random() < BM_NATURAL_SUPER) eventId = BM_SUPER_BLOOD_MOON
  else if (tier >= 4 && tier < 99 && Math.random() < BM_NATURAL_BLOOD) eventId = BM_BLOOD_MOON
  if (eventId == null) return
  data.putString(BM_KEY_EVENT, eventId)
  data.remove(BM_KEY_WAIT_DAY)
  console.info('blood_moon: natural ' + eventId + ' tonight (day ' + time.day + ', tier ' + tier + ')')
}

// 予約した夜が来たら、雨を止めて血の月を起こす。
// 毎 tick 見る(/time set で昼と夜をすぐ切り替えたときも、昼を見落とさないように。予約が無ければ contains だけで終わる)
ServerEvents.tick(event => {
  if (event.server.getTickCount() % BM_CLEANUP_INTERVAL === 0) {
    try {
      bmCleanupForecast(event.server.overworld())
    } catch (e) {
      if (!bmCleanupWarned) console.warn('blood_moon: failed to clean up the forecast (shown once): ' + e)
      bmCleanupWarned = true
    }
  }
  var data = event.server.persistentData
  bmNaturalRoll(event.server)
  if (!data.contains(BM_KEY_EVENT)) return
  if (data.contains(BM_KEY_DAY_OLD)) data.remove(BM_KEY_DAY_OLD) // 古い形の予約は「次の夜」として扱う

  var overworld = event.server.overworld()
  var time = bmTime(overworld)
  if (!bmIsNight(time)) {
    data.remove(BM_KEY_WAIT_DAY) // 昼を見たので、次の夜に起こす
    return
  }
  if (data.contains(BM_KEY_WAIT_DAY)) return // 夜に吹いた、その夜のうち

  var eventId = data.getString(BM_KEY_EVENT)
  data.remove(BM_KEY_EVENT)
  data.remove(BM_KEY_WAIT_DAY)
  try {
    overworld.setWeatherParameters(BM_CLEAR_WEATHER, 0, false, false)
    var forecast = $BmEC.lunarForecastWorldData(overworld)
    if (forecast.isPresent()) forecast.get().setLunarEvent(bmEventKey(eventId))
    console.info('blood_moon: started ' + eventId + ' on day ' + time.day)
  } catch (e) {
    console.warn('blood_moon: failed to start ' + eventId + ': ' + e)
  }
})

// 角笛を吹いてから血の月が始まるまで、寝られなくする(始まった後は Enhanced Celestials が止める)
NativeEvents.onEvent($BmCanPlayerSleepEvent, event => {
  var player = event.getEntity()
  var server = player.getServer()
  if (server == null || !server.persistentData.contains(BM_KEY_EVENT)) return
  event.setProblem($BmBedSleepingProblem.OTHER_PROBLEM)
  player.setStatusMessage(Text.darkRed(Text.translatable('kubejs.blood_moon.cannot_sleep')))
})

// 血の月の間にプレイヤーが倒した敵が、限定素材を落とす
EntityEvents.drops(event => {
  var victim = event.entity
  if (!(victim instanceof $BmEnemy)) return
  // DamageSource.getEntity は KubeJS から呼べなかった(「Cannot find function getEntity」、2026-10-04)。
  // KubeJS が足している getPlayer(原因がプレイヤーならそのプレイヤー、矢などの間接攻撃も含む)を使う
  var killer = event.source.getPlayer()
  if (killer == null) return
  // victim.level() は「Cannot call property level」、ServerLevel.equals は「Cannot find function equals」で、
  // どちらも KubeJS から呼べなかった(2026-10-04)。オーバーワールドかどうかは比べず、倒れた場所のワールドの今の出来事を聞く。
  // Enhanced Celestials は月の出来事をオーバーワールドにしか持たないので、ネザーなどでは null になり、落とさない
  var drops = BM_DROPS[bmCurrentEvent(event.level)]
  if (drops == null) return
  drops.forEach(drop => {
    if (Math.random() < drop.chance) event.addDrop(Item.of(drop.item))
  })
})

// レシピ(ユーザーの決定 2026-10-04)
//   血月の角笛 = ヤギの角笛 + 血液瓶(Iron's) + 怪物の肉 ×2(Born in Chaos)  … 中盤
//   紅蝕の角笛 = 血月の角笛 + 血月の欠片 ×4 + ドラゴンの血(Ice and Fire、3 種のどれか)  … 終盤
ServerEvents.recipes(event => {
  event.custom({
    type: 'minecraft:crafting_shapeless',
    category: 'misc',
    ingredients: [
      { item: 'minecraft:goat_horn' },
      { item: 'irons_spellbooks:blood_vial' },
      { item: 'born_in_chaos_v1:monster_flesh' },
      { item: 'born_in_chaos_v1:monster_flesh' },
    ],
    result: { id: 'kubejs:blood_moon_horn', count: 1 },
  }).id('kubejs:blood_moon_horn')

  event.custom({
    type: 'minecraft:crafting_shapeless',
    category: 'misc',
    ingredients: [
      { item: 'kubejs:blood_moon_horn' },
      { item: 'kubejs:blood_moon_shard' },
      { item: 'kubejs:blood_moon_shard' },
      { item: 'kubejs:blood_moon_shard' },
      { item: 'kubejs:blood_moon_shard' },
      [
        { item: 'iceandfire:fire_dragon_blood' },
        { item: 'iceandfire:ice_dragon_blood' },
        { item: 'iceandfire:lightning_dragon_blood' },
      ],
    ],
    result: { id: 'kubejs:crimson_eclipse_horn', count: 1 },
  }).id('kubejs:crimson_eclipse_horn')
})
