// 宝箱の中身を確かめるテスト用のコマンド (claude4、T50、2026-12-12)。OP だけが使える
//   /testloot <宝箱の表> <回数>
//   例: /testloot minecraft:chests/simple_dungeon 30
// 目の前(東向きに 1 列)に樽を並べ、表を指定の回数だけ引いて中に入れる(樽 1 つに 3 回分)。
// 引くのはコマンドを打った人として(execute as)なので、Apotheosis の称号付きの装備(affix_loot)や宝石の差し込み、
// ワールドのティアによる重みも、本物の宝箱を開けたときと同じに効く。
// 終わったら、出た魔導書・杖の数と名前をチャットに出す。前に置いた樽の場所は中身ごと置き直す
const TL_ROLLS_PER_BARREL = 3
const TL_MAX_TIMES = 90
const $TLBlockPos = Java.loadClass('net.minecraft.core.BlockPos')

function tlIsMageItem(id) {
  return id.indexOf('spell_book') >= 0 || id.indexOf('staff') >= 0 || id === 'irons_spellbooks:artificer_cane' || id === 'irons_spellbooks:lightning_rod'
}

function tlRun(source, table, times) {
  var player = source.getPlayerOrException()
  var server = source.getServer()
  var level = source.getLevel()
  times = Math.max(1, Math.min(TL_MAX_TIMES, times))
  var x0 = Math.floor(player.x) + 2
  var y = Math.floor(player.y)
  var z = Math.floor(player.z)
  var name = String(player.getGameProfile().getName())
  var barrels = Math.ceil(times / TL_ROLLS_PER_BARREL)
  var done = 0
  for (var b = 0; b < barrels; b++) {
    var x = x0 + b
    server.runCommandSilent('setblock ' + x + ' ' + y + ' ' + z + ' minecraft:air')
    server.runCommandSilent('setblock ' + x + ' ' + y + ' ' + z + ' minecraft:barrel[facing=up]')
    for (var r = 0; r < TL_ROLLS_PER_BARREL && done < times; r++, done++) {
      server.runCommandSilent('execute as ' + name + ' at @s run loot insert ' + x + ' ' + y + ' ' + z + ' loot ' + table)
    }
  }
  var found = []
  for (var b2 = 0; b2 < barrels; b2++) {
    var be = level.getBlockEntity(new $TLBlockPos(x0 + b2, y, z))
    if (be == null) continue
    for (var i = 0; i < be.getContainerSize(); i++) {
      var st = be.getItem(i)
      if (!st.isEmpty() && tlIsMageItem(String(st.id))) found.push(st.getHoverName().getString())
    }
  }
  source.sendSystemMessage(Text.of(table + ' を ' + times + ' 回引いて、樽 ' + barrels + ' 個に入れました(x ' + x0 + '〜' + (x0 + barrels - 1) + ')'))
  source.sendSystemMessage(Text.of('魔導書・杖: ' + found.length + ' 個' + (found.length > 0 ? '(' + found.join('、') + ')' : '')))
  return 1
}

ServerEvents.commandRegistry(event => {
  var Commands = event.commands
  var Arguments = event.arguments
  event.register(Commands.literal('testloot')
    .requires(s => s.hasPermission(2))
    .then(Commands.argument('table', Arguments.RESOURCE_LOCATION.create(event))
      .then(Commands.argument('times', Arguments.INTEGER.create(event))
        .executes(ctx => tlRun(ctx.getSource(), String(Arguments.RESOURCE_LOCATION.getResult(ctx, 'table')), Number(Arguments.INTEGER.getResult(ctx, 'times')))))))
})
