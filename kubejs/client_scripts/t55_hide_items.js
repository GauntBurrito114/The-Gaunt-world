// JEI・EMI から隠すアイテム (claude4、T55、2026-12-11)
// Abyss(Dive Into The Abyss)の武器と杖は使わない。レシピは server_scripts/t55_recipes.js で消してある(一覧も同じにする)
RecipeViewerEvents.removeEntries('item', event => {
  [
    'wardentools:abyssal_scythe',
    'wardentools:radiant_spear',
    'wardentools:radiant_staff',
    'wardentools:warden_heart',
  ].forEach(id => event.remove(id))
})
