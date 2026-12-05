import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import monkey from "vite-plugin-monkey";
import { version } from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [
    vue(),
    monkey({
      entry: "src/main.ts",
      userscript: {
        name: "YouTube 增强",
        namespace: "local.youtube.enhancer",
        version,
        description:
          "YouTube 评论与直播弹幕、播放、音量、画质、循环、小窗及外观增强",
        match: [
          "https://www.youtube.com/*",
          "https://www.youtube-nocookie.com/embed/*",
        ],
        "run-at": "document-start",
        "inject-into": "page",
      },
    }),
  ],
});
