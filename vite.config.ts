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
        namespace: "https://github.com/Serendipity404/Enhancer-for-YouTube",
        version,
        author: "Serendipity404",
        downloadURL: "https://greasyfork.org/zh-CN/scripts/609294",
        description:
          "YouTube 评论与直播弹幕、播放、音量、画质、循环、小窗及外观增强",
        match: [
          "https://www.youtube.com/*",
          "https://m.youtube.com/*",
          "https://www.youtube-nocookie.com/embed/*",
        ],
        "run-at": "document-start",
        "inject-into": "page",
      },
    }),
  ],
});
