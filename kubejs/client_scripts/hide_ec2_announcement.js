// Enhanced Celestials 6.0.2.6 の「Enhanced Celestials 2 is here!」(後継版のお知らせ)の画面を出さない (claude4)
// ユーザーの要望 (2026-10-04、claude1 から引き継ぎ): ワールドに入るたびに出るのを止めたい。mod の設定項目は無い
//
// mod はログインのたびに EC2AnnouncementTrigger.pending を true にし、次のティックで pending を false にしてから
// Minecraft.setScreen(new EC2AnnouncementScreen()) を呼ぶ(claude1 が bytecode で確認)。
// 画面が開く直前の NeoForge の ScreenEvent.Opening でこの画面だけを止める。pending は先に false になっているので、出直さない。
// 画面の種類は instanceof で見分ける(KubeJS から getClass などの Object のメソッドは呼べないことがあるため)
// Enhanced Celestials を更新したら、画面のクラス名が変わっていないか確かめる
const $HeScreenOpening = Java.loadClass('net.neoforged.neoforge.client.event.ScreenEvent$Opening')
const $HeEC2AnnouncementScreen = Java.loadClass('dev.corgitaco.enhancedcelestials.client.gui.EC2AnnouncementScreen')

NativeEvents.onEvent($HeScreenOpening, event => {
  if (event.getNewScreen() instanceof $HeEC2AnnouncementScreen) {
    event.setCanceled(true)
  }
})
