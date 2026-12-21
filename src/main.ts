import { installLayout } from "./layout";
import { createApp, watchEffect } from "vue";
import { locale, t } from "./i18n";
import { followYouTube } from "./i18n/locale";
import {
  GM_registerMenuCommand,
  GM_unregisterMenuCommand,
  unsafeWindow,
} from "$";
import App from "./App.vue";
import { ui, VERSION, disposeStore } from "./store";
import { installExperiments } from "./experiments";
import { installCodecs } from "./codecs";
import { startRuntime } from "./runtime";
const win = unsafeWindow as any;
if (win.__YE) win.__YE.dispose();
const restoreCodecs = installCodecs();
const restoreExperiments = installExperiments();
function boot() {
  const stopLanguage = followYouTube(win);
  const host = document.createElement("div");
  const stopMenu = watchEffect((onCleanup) => {
    host.lang = locale.value;
    const menu = GM_registerMenuCommand(t("YouTube 增强设置"), () => (ui.open = true));
    onCleanup(() => GM_unregisterMenuCommand(menu));
  });
  host.id = "youtube-enhancer";
  host.dataset.version = VERSION;
  const shadow = host.attachShadow({ mode: "open" });
  document.documentElement.append(host);
  const mount = document.createElement("div");
  shadow.append(mount);
  const app = createApp(App);
  const runtime = startRuntime(host);
  const stopLayout = installLayout();
  app.mount(mount);
  win.__YE = {
    version: VERSION,
    snapshot: runtime.snapshot,
    dispose() {
      stopLayout();
      runtime.dispose();
      stopMenu();
      stopLanguage();
      disposeStore();
      restoreCodecs();
      restoreExperiments();
      app.unmount();
      host.remove();
      delete win.__YE;
    },
  };
}
if (document.documentElement) boot();
else
  new MutationObserver((_r, o) => {
    if (document.documentElement) {
      o.disconnect();
      boot();
    }
  }).observe(document, { childList: true });
