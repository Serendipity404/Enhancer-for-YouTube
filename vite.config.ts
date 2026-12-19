import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import monkey from "vite-plugin-monkey";
import pkg from "./package.json" with { type: "json" };
const { version } = pkg;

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
        downloadURL: "https://update.greasyfork.org/scripts/609294/YouTube%20%E5%A2%9E%E5%BC%BA.user.js",
        description:
          "YouTube 双语字幕、字幕样式与下载、评论与直播弹幕、播放、音量、画质、循环、小窗及外观增强",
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
