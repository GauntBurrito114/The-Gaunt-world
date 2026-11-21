// /moblevel で決めた mob のレベルを、Neat の頭上の表示に出す (claude4)
// RPG Mob Leveling System の表示(Neat の名前の横の Lv)は、クライアント側のエンティティのタグ am_level_<数値> を読み、
// 無ければクライアントで経過日数から計算する。タグはサーバーからクライアントへ送られないので、/moblevel で変えたレベルが表示に出なかった
// (2026-10-09 ユーザーの確認)。サーバー(server_scripts/mob_level_command.js)が送ってくるレベルを、クライアント側の
// エンティティにタグとして付ける。level が負なら、タグを外してクライアントの計算に戻す
// 変数名に Md を付けているのは、同じクライアントスクリプト同士で名前がぶつからないようにするため
const MD_CHANNEL = 'claude4_moblevel'
const MD_TAG_PREFIX = 'am_level_'

NetworkEvents.dataReceived(MD_CHANNEL, event => {
  var player = event.player
  if (player == null) return
  // Entity.level() は KubeJS から関数として呼べないことがあるので、KubeJS のプロパティ level を使う
  var entity = player.level.getEntity(event.data.getInt('id'))
  if (entity == null) return
  var old = []
  var it = entity.getTags().iterator()
  while (it.hasNext()) {
    var tag = String(it.next())
    if (tag.indexOf(MD_TAG_PREFIX) === 0) old.push(tag)
  }
  old.forEach(tag => entity.removeTag(tag))
  var level = event.data.getDouble('level')
  if (level >= 0) entity.addTag(MD_TAG_PREFIX + level)
})
