// 最終武器 Zenith(The Zenith Sword 1.1.2)の既定のデータを書き換える (claude4)
// ユーザーの決定 (2026-09-15): 飛ぶ剣の見た目は材料の武器(ドラゴンスチールは 3 本とも)、Iron's の呪文の枠は 5
// レシピは server_scripts/zenith.js
//
// レシピの完成品だけにデータを付けると、クリエイティブやコマンドで出した Zenith は mod の既定(バニラの剣の見た目・呪文の枠なし)のままになる。
// NeoForge の ModifyDefaultComponentsEvent(mod バスのイベント)で zenith:zenith の既定のデータそのものを変える。
// 値は JS のオブジェクトで書き、KubeJS がコンポーネントのコーデックで変換する(zenith:zenith_parts の item は ID の文字列で読める)
//
// Zenith の飛ぶ剣は zenith:zenith_parts(部品のリスト)で決まり、攻撃のたびに部品から 1 本がランダムに選ばれて飛ぶ。
// zenith_parts が無いか空だと攻撃できない。
// Iron's Spellbooks は irons_spellbooks:spell_container を持つアイテムに Arcane Anvil で呪文を付けられる
// (Zenith は SwordItem ではないので、このデータが無いと付けられない)。maxSpells が枠の数
const $ModifyDefaultComponentsEvent = Java.loadClass('net.neoforged.neoforge.event.ModifyDefaultComponentsEvent')
const $BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const $ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')

// ZenithPart の既定値(ZenithItem.createZenithParts と同じ)
const ZENITH_PART_DEFAULT = {
  rotation_center_height: 0.125,
  rotation: 0.7853981852531433, // π/4
  scale: 1.75,
  trail_width: 1.0,
}

// 3D モデル(builtin/entity)のアイテムは向きの基準が違うので、部品ごとに rotation を上書きする。
// カタクリズムのボス武器は GROUND の表示で 180 度ひっくり返る指定を持ち、既定の 0.785 では柄が先に飛ぶ。
// ユーザーが A(0.785)・B(+90)・C(+180)・E(+135)をゲーム内で見比べ、C を採用 (2026-09-18)。
// 飛行中のロールのせいで行きと帰りの両方を正しくすることはできない(部品の角度は 1 軸だけ)
const ZENITH_ROTATION_3D = 3.9269908169872414 // 既定 π/4 + π
// 3D モデルの部品は大きく見えるので 35% 小さくする(= 元の 65%。ユーザーの希望、2026-09-19。15% 減 → 50% → 35% 減と見比べて決めた)
const ZENITH_PART_3D = { rotation: ZENITH_ROTATION_3D, scale: 1.75 * 0.65 }

// [アイテム, 軌跡の色(RGB), 既定から変える値(省略可)]
const ZENITH_PART_WEAPONS = [
  ['cataclysm:the_incinerator', 0xFF6A1F, ZENITH_PART_3D], // Ignis(3D モデル)
  ['cataclysm:soul_render', 0x4FD8E0, ZENITH_PART_3D],     // Maledictus(3D モデル)
  ['iceandfire:dragonsteel_fire_sword', 0xE0402A],
  ['iceandfire:dragonsteel_ice_sword', 0x8FD8FF],
  ['iceandfire:dragonsteel_lightning_sword', 0xB070FF],
  ['simplyswords:awakened_lichblade', 0x7A3FD0],
  ['irons_spellbooks:boreal_blade', 0x6FB8FF],
  ['twilightforest:fiery_sword', 0xFF9A2E],
  ['aether:valkyrie_lance', 0xFFD76A],
  ['deeperdarker:warden_sword', 0x0F9E9E],
]

// 引数の分割代入([item, color] => ...)は Rhino で item・color がスクリプト全体の var として漏れるらしいので使わない
const ZENITH_PARTS = ZENITH_PART_WEAPONS.map(entry => Object.assign({ item: entry[0], color: entry[1] }, ZENITH_PART_DEFAULT, entry.length > 2 ? entry[2] : {}))
// Zenith 自身(mod の既定と同じ色・大きさ)
ZENITH_PARTS.push(Object.assign({}, ZENITH_PART_DEFAULT, { item: 'zenith:zenith', color: 11730868, scale: 3.5, trail_width: 1.5 }))

const ZENITH_SPELL_CONTAINER = {
  maxSpells: 5,
  spellWheel: true,
  mustEquip: false,
  data: [],
}

// 注意: 処理の中の const item が「redeclaration of var item」になった (2026-09-15)。上の map の引数の分割代入で
// item がスクリプト全体の var として作られていたためと見ている。念のため処理の中では変数を宣言せず、補助の関数は function と var で書く
function zenithComponentType(id) {
  var type = $BuiltInRegistries.DATA_COMPONENT_TYPE.get($ResourceLocation.parse(id))
  if (type == null) throw new Error('Unknown data component: ' + id)
  return type
}

function zenithItem() {
  return $BuiltInRegistries.ITEM.get($ResourceLocation.parse('zenith:zenith'))
}

// builder.set(型, 値) の値は JS のオブジェクトのまま渡す。KubeJS が DataComponentPatch$Builder.set の値を
// コンポーネントごとの変換(JS → JSON → コーデック)で Java の値に直す。
// 先に Java の値(ZenithPart のリスト)に変換して渡すと、KubeJS がそれを JSON に戻せず例外になり、起動がクラッシュした (2026-09-15)。
// 失敗しても起動を止めないように try/catch で受け、警告をログに出す(その場合 Zenith は mod の既定のまま)。
// console.error にすると KubeJS のエラー画面でタイトル画面へ進めなくなるので console.warn にする
NativeEvents.onEvent($ModifyDefaultComponentsEvent, event => {
  try {
    event.modify(zenithItem(), builder => {
      builder.set(zenithComponentType('zenith:zenith_parts'), ZENITH_PARTS)
      builder.set(zenithComponentType('irons_spellbooks:spell_container'), ZENITH_SPELL_CONTAINER)
    })
    console.info('Zenith: default components set (' + ZENITH_PARTS.length + ' parts, ' + ZENITH_SPELL_CONTAINER.maxSpells + ' spell slots)')
  } catch (e) {
    console.warn('Zenith: failed to set default components, Zenith keeps the mod defaults: ' + e)
  }
})
