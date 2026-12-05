import { installLayout } from "./layout";
import { createApp } from "vue";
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
  const host = document.createElement("div");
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
      disposeStore();
      GM_unregisterMenuCommand(menu);
      restoreCodecs();
      restoreExperiments();
      app.unmount();
      host.remove();
      delete win.__YE;
    },
  };
}
const menu = GM_registerMenuCommand("YouTube 增强设置", () => (ui.open = true));
if (document.documentElement) boot();
else
  new MutationObserver((_r, o) => {
    if (document.documentElement) {
      o.disconnect();
      boot();
    }
  }).observe(document, { childList: true });
