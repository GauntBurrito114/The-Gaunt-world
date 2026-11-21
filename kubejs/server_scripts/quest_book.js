// 初めてワールドに入ったプレイヤーに、クエストの本(FTB Quests)を 1 冊渡す (claude4)
// 攻略ルートの作り込み(2026-10-23、計画書 https://claude.ai/artifact/M46DXmbwSLTY92FSsGS3cw の 04 節)。
// 渡したかどうかはプレイヤーの永続データ(ワールドと一緒に保存される)に残し、2 回目からは渡さない
const QB_KEY = 'claude4QuestBookGiven'

PlayerEvents.loggedIn(event => {
  const player = event.player
  if (player.persistentData.getBoolean(QB_KEY)) return
  player.give('ftbquests:book')
  player.persistentData.putBoolean(QB_KEY, true)
})
