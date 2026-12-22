import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import monkey from "vite-plugin-monkey";
import pkg from "./package.json" with { type: "json" };
const { version } = pkg;
const name = "TubeCue · YouTube 双语字幕、弹幕与播放控制";

export default defineConfig({
  plugins: [
    vue(),
    monkey({
      entry: "src/main.ts",
      userscript: {
        name: {
          "": name,
          en: "TubeCue – Bilingual Subtitles, Scrolling Comments & Playback Controls for YouTube",
          "zh-CN": name,
          "zh-TW": "TubeCue · YouTube 雙語字幕、彈幕與播放控制",
          ja: "TubeCue – YouTubeの2言語字幕・流れるコメント・再生コントロール",
        },
        // Keep the original namespace and update endpoint across the rename.
        namespace: "https://github.com/Serendipity404/Enhancer-for-YouTube",
        version,
        author: "Serendipity404",
        downloadURL: "https://update.greasyfork.org/scripts/609294/YouTube%20%E5%A2%9E%E5%BC%BA.user.js",
        description: {
          "": "YouTube 双语字幕、字幕样式与下载、评论与直播弹幕、播放、音量、画质、循环、小窗及外观增强",
          en: "Enhance YouTube with bilingual subtitles, subtitle styling and downloads, scrolling comments and live chat, playback, volume and quality controls, looping, a miniplayer and themes.",
          "zh-CN": "YouTube 双语字幕、字幕样式与下载、评论与直播弹幕、播放、音量、画质、循环、小窗及外观增强",
          "zh-TW": "YouTube 雙語字幕、字幕樣式與下載、留言與直播彈幕、播放、音量、畫質、循環播放、迷你播放器及外觀增強",
          ja: "YouTube の機能を拡張。2 言語字幕、字幕の装飾とダウンロード、流れるコメントとライブチャット、再生・音量・画質の調整、ループ再生、ミニプレーヤー、テーマに対応。",
        },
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
