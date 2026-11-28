// 職業(自作スキルツリー)を変えるコマンド /gauntclass (claude4)
// claude1 の引き継ぎ(docs/claude-notes.md「自作スキルツリー」の転職の書)。ユーザーの決定 (2026-11-29):
//   アイテムは作らず、コマンドで職業を変えられる仕組みだけにする。OP(権限 2)専用
//
//   /gauntclass set <プレイヤー> <warrior|archer|mage>  職業をその職業に変える(元の職業のツリーは消える)
//   /gauntclass clear <プレイヤー>                     職業を外す(職業選びの画面で選び直せる)
//   /gauntclass get <プレイヤー>                       今の職業を表示する
//
// 職業の仕組み(tools/skill-tree/gen.py と Pufferfish's Skills 0.19.0 の jar で確認、2026-11-29):
//   - 職業選びのカテゴリ gauntskills:class_select にある根のマス(warrior_0 など、<職業>_<番号>)を開けると職業が決まる。
//     マスの報酬は タグ gauntskills.class.<職業>・職業のツリーのカテゴリを開け閉めするコマンド・短所の能力値。
//     マスを閉じると報酬が外れ、lock_command で職業のツリーが閉じる
//   - Category.erase はそのカテゴリのプレイヤーのデータ(開けたマス・経験値・ポイント)を消してから報酬を付け直すので、
//     元の職業のツリーの能力値・能力のタグも外れる
// 職業を変えると、元の職業のツリーで育てた分(マスと経験値)はなくなる。生活のツリーは触らない
const $GcSkillsAPI = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI')
const $GcResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')

const GC_NS = 'gauntskills'
const GC_SELECT = GC_NS + ':class_select'
const GC_CLASSES = { warrior: '戦士', archer: '弓使い', mage: '魔導士' }

function gcCategory(id) {
  var found = $GcSkillsAPI.getCategory($GcResourceLocation.parse(id))
  return found.isPresent() ? found.get() : null
}

// 職業選びの根のマス(<職業>_<番号>)を探す
function gcRootSkill(select, cid) {
  var it = select.streamSkills().iterator()
  while (it.hasNext()) {
    var skill = it.next()
    var id = String(skill.getId())
    if (id.substring(0, id.lastIndexOf('_')) === cid) return skill
  }
  return null
}

// 今の職業(根のマスを開けている職業)。無ければ null
function gcCurrent(select, player) {
  for (var cid in GC_CLASSES) {
    var skill = gcRootSkill(select, cid)
    if (skill != null && String(skill.getState(player).name()) === 'UNLOCKED') return cid
  }
  return null
}

// 職業を外す: 根のマスを閉じ(職業のツリーが閉じ、短所とタグが外れる)、そのツリーのデータを消す
function gcClear(select, player, cid) {
  var skill = gcRootSkill(select, cid)
  if (skill != null) skill.lock(player)
  var tree = gcCategory(GC_NS + ':' + cid)
  if (tree != null) tree.erase(player)
}

function gcSelectOrFail(source) {
  var select = gcCategory(GC_SELECT)
  if (select == null) source.sendFailure(Text.of('職業選びのカテゴリ ' + GC_SELECT + ' が読み込まれていません'))
  return select
}

function gcSetCommand(source, players, cid) {
  var select = gcSelectOrFail(source)
  if (select == null) return 0
  var root = gcRootSkill(select, cid)
  if (root == null) {
    source.sendFailure(Text.of('職業選びに ' + cid + ' のマスがありません'))
    return 0
  }
  var changed = 0
  players.forEach(player => {
    var current = gcCurrent(select, player)
    if (current === cid) {
      source.sendFailure(Text.of(player.getName().getString() + ' はすでに' + GC_CLASSES[cid] + 'です'))
      return
    }
    if (current != null) gcClear(select, player, current)
    root.unlock(player)
    changed++
    source.sendSystemMessage(Text.of(player.getName().getString() + ' の職業を ' +
      (current != null ? GC_CLASSES[current] : 'なし') + ' → ' + GC_CLASSES[cid] + ' にしました'))
  })
  return changed
}

function gcClearCommand(source, players) {
  var select = gcSelectOrFail(source)
  if (select == null) return 0
  var changed = 0
  players.forEach(player => {
    var current = gcCurrent(select, player)
    if (current == null) {
      source.sendFailure(Text.of(player.getName().getString() + ' は職業を選んでいません'))
      return
    }
    gcClear(select, player, current)
    changed++
    source.sendSystemMessage(Text.of(player.getName().getString() + ' の職業(' + GC_CLASSES[current] +
      ')を外しました。職業選びの画面で選び直せます'))
  })
  return changed
}

function gcGetCommand(source, players) {
  var select = gcSelectOrFail(source)
  if (select == null) return 0
  players.forEach(player => {
    var current = gcCurrent(select, player)
    source.sendSystemMessage(Text.of(player.getName().getString() + ' の職業: ' +
      (current != null ? GC_CLASSES[current] + '(' + current + ')' : 'なし')))
  })
  return players.size()
}

// 職業ごとの set の枝。ループの中で直接 ctx => ... を作ると、Rhino で最後の職業を全部の枝が指す恐れがあるので関数で包む
function gcClassLiteral(Commands, Arguments, cid) {
  return Commands.literal(cid)
    .executes(ctx => gcSetCommand(ctx.getSource(), Arguments.PLAYERS.getResult(ctx, 'targets'), cid))
}

ServerEvents.commandRegistry(event => {
  var Commands = event.commands
  var Arguments = event.arguments
  var set = Commands.argument('targets', Arguments.PLAYERS.create(event))
  for (var cid in GC_CLASSES) set = set.then(gcClassLiteral(Commands, Arguments, cid))
  event.register(Commands.literal('gauntclass')
    .requires(source => source.hasPermission(2))
    .then(Commands.literal('set').then(set))
    .then(Commands.literal('clear')
      .then(Commands.argument('targets', Arguments.PLAYERS.create(event))
        .executes(ctx => gcClearCommand(ctx.getSource(), Arguments.PLAYERS.getResult(ctx, 'targets')))))
    .then(Commands.literal('get')
      .then(Commands.argument('targets', Arguments.PLAYERS.create(event))
        .executes(ctx => gcGetCommand(ctx.getSource(), Arguments.PLAYERS.getResult(ctx, 'targets'))))))
})
