// クエストの「到達点・入り口の装備」の判定 (claude4、T55、2026-12-10)
// FTB Quests には「一覧のどれか 1 つを持つ」のアイテムのタスクが無いので、ここで持ち物を見て、持っていればステージ(claude4gear.<名前>)を付ける。
// クエストは gamestage のタスクでステージを見る(FTB Library のステージは、KubeJS が無ければエンティティのタグ。どちらでも player.stages で付く)
// 一覧は docs/tools/gen_tier_quests.py の GEAR と同じ。変えたら両方直す
// 一度付いたステージは外さない(装備を手放してもクエストは済んだまま)
const QG_GEAR = {
  't1_reach': ['aether:gravitite_helmet', 'aether:gravitite_chestplate', 'aether:gravitite_leggings', 'aether:gravitite_boots', 'aether:gravitite_sword', 'aether:valkyrie_lance', 'magistuarmory:jousting_chestplate', 'irons_spellbooks:iron_spell_book'],
  't1_entry': ['aether:valkyrie_helmet', 'aether:valkyrie_chestplate', 'aether:valkyrie_leggings', 'aether:valkyrie_boots', 'aether:phoenix_helmet', 'aether:phoenix_chestplate', 'aether:phoenix_leggings', 'aether:phoenix_boots', 'mowziesmobs:wrought_axe'],
  't2_reach': ['twilightforest:fiery_chestplate', 'twilightforest:fiery_sword', 'twilightforest:knightmetal_chestplate', 'twilightforest:knightmetal_sword', 'twilightforest:yeti_chestplate', 'twilightforest:steeleaf_chestplate', 'twilightforest:steeleaf_sword', 'irons_spellbooks:cryomancer_chestplate', 'irons_spellbooks:electromancer_chestplate', 'irons_spellbooks:archevoker_chestplate', 'irons_spellbooks:cultist_chestplate', 'irons_spellbooks:plagued_chestplate', 'irons_spellbooks:priest_chestplate', 'irons_spellbooks:shadowwalker_chestplate'],
  't2_entry': ['twilight_endgame:ruler_of_the_land_sword', 'irons_spellbooks:necronomicon_spell_book', 'irons_spellbooks:blood_staff'],
  't3_reach': ['cataclysm:cursium_chestplate', 'cataclysm:soul_render', 'born_in_chaos_v1:dark_metal_armor_chestplate', 'minecraft:netherite_chestplate', 'irons_spellbooks:boreal_blade', 'irons_spellbooks:netherite_spell_book', 'irons_spellbooks:netherite_mage_chestplate', 'irons_spellbooks:pyromancer_chestplate', 'cataclysm_spellbooks:cursium_mage_chestplate'],
  't3_entry': ['cataclysm:ignitium_chestplate', 'cataclysm:the_incinerator', 'iceandfire:dragonsteel_fire_chestplate', 'iceandfire:dragonsteel_fire_sword', 'cataclysm_spellbooks:ignis_spell_book', 'cataclysm_spellbooks:ignis_chestplate'],
  't4_reach': ['deeperdarker:warden_chestplate', 'deeperdarker:warden_sword', 'cataclysm:ceraunus', 'darkermagic:volume_of_the_deep', 'darkermagic:warden_mage_chestplate', 'darkermagic:whisper_staff', 'cataclysm_spellbooks:excelsius_power_chestplate', 'cataclysm_spellbooks:excelsius_resist_chestplate', 'cataclysm_spellbooks:excelsius_speed_chestplate', 'ars_nouveau:archmage_spell_book'],
  't4_entry': ['cataclysm:tidal_claws', 'cataclysm_spellbooks:abyssal_rune', 'cataclysm_spellbooks:leviathans_blessing', 'kubejs:crimson_eclipse_crystal'],
  't5_entry': ['wardentools:radiance_cristal_helmet', 'wardentools:radiance_cristal_chestplate', 'wardentools:radiance_cristal_leggings', 'wardentools:radiance_cristal_boots'],
  't5_reach': ['betterend:aeternium_chestplate', 'betterend:aeternium_sword', 'betterend:crystalite_chestplate', 'betterend:terminite_chestplate', 'betterend:thallasium_chestplate', 'cataclysm:void_forge', 'cataclysm_spellbooks:abyssal_warlock_chestplate'],
  't5_final': ['zenith:zenith', 'gauntabilities:astral_staff'],
}
const QG_INTERVAL = 40 // tick(2 秒ごと)

function qgCheck(player) {
  var missing = []
  Object.keys(QG_GEAR).forEach(name => {
    if (!player.stages.has('claude4gear.' + name)) missing.push(name)
  })
  if (missing.length === 0) return
  var have = {}
  var inv = player.getInventory()
  for (var i = 0; i < inv.getContainerSize(); i++) {
    var st = inv.getItem(i)
    if (!st.isEmpty()) have[String(st.id)] = true
  }
  missing.forEach(name => {
    if (QG_GEAR[name].some(id => have[id])) {
      player.stages.add('claude4gear.' + name)
      console.info('quest_gear: ' + player.username + ' got claude4gear.' + name)
    }
  })
}

var qgWarned = false
ServerEvents.tick(event => {
  if (Number(event.server.getTickCount()) % QG_INTERVAL !== 0) return
  try {
    event.server.getPlayerList().getPlayers().forEach(p => qgCheck(p))
  } catch (e) {
    if (!qgWarned) console.warn('quest_gear: check failed (shown once): ' + e)
    qgWarned = true
  }
})
