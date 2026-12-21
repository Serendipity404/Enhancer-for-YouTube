import { enhancedPresets, deepPresets } from "./themes";
import { label, languageNames, t } from "./i18n";
export type Value = string | number | boolean;
export interface Field {
  key: string;
  label: string;
  type: "check" | "number" | "range" | "select" | "text" | "color" | "code";
  value: Value;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  hint?: string;
}
const check = (key: string, label: string, value = false): Field => ({
  key,
  label,
  type: "check",
  value,
});
const num = (
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step = 1,
): Field => ({ key, label, type: "number", value, min, max, step });
const select = (
  key: string,
  label: string,
  value: string,
  options: string[],
): Field => ({ key, label, type: "select", value, options });
const code = (key: string, label: string, value = ""): Field => ({
  key,
  label,
  type: "code",
  value,
});
export const qualities = [
  "auto",
  "highres",
  "hd2880",
  "hd2160",
  "hd1440",
  "hd1080",
  "hd720",
  "large",
  "medium",
  "small",
  "tiny",
];
export const sizes = [
  "320x180",
  "480x270",
  "560x315",
  "640x360",
  "854x480",
  "960x540",
  "1280x720",
];
export const commands: Record<string, string> = {
  loop: "循环设置",
  stop: "停止加载",
  reverse: "反转播放列表",
  boost: "音量增强",
  cards: "信息卡与结束画面",
  cinema: "影院模式",
  size: "扩大播放器",
  center: "居中播放器",
  popup: "弹出播放器",
  slower: "减速",
  speed: "默认倍速",
  faster: "加速",
  normal: "正常倍速",
  filters: "视频滤镜",
  flip: "水平翻转",
  flipY: "垂直翻转",
  shot: "截图",
  pip: "画中画",
  comments: "显示/隐藏评论",
  related: "显示/隐藏推荐",
  script: "执行自定义脚本",
  shortcuts: "快捷键设置",
  settings: "设置",
  theme: "切换深色主题",
  deep: "切换深黑主题",
  customTheme: "切换自定义主题",
  focus: "聚焦播放器",
  experiments: "实验设置",
};
const languages = [
  "zh-Hans",
  "zh-Hant",
  "en",
  "ja",
  "ko",
  "fr",
  "es",
  "de",
  "ru",
  "pt",
  "it",
  "ar",
  "hi",
  "vi",
  "th",
  "id",
  "tr",
  "nl",
  "pl",
  "uk",
  "yue",
  "zh-HK",
];
function lineFields(prefix: string) {
  const color = (key: string, label: string, value: string): Field => ({
    key: prefix + key,
    label,
    type: "color",
    value,
  });
  return [
    select(prefix + "Font", "字体", "无衬线", [
      "无衬线",
      "衬线",
      "等宽",
      "微软雅黑",
      "宋体",
      "楷体",
    ]),
    num(prefix + "Size", "字号", prefix === "subA" ? 26 : 22, 10, 100),
    check(prefix + "Bold", "粗体"),
    check(prefix + "Italic", "斜体"),
    color("Color", "文字颜色", "#ffffff"),
    num(prefix + "Opacity", "文字不透明度", 100, 0, 100),
    color("Background", "背景颜色", "#000000"),
    num(prefix + "Alpha", "背景不透明度", 75, 0, 100),
    num(prefix + "Radius", "圆角", 3, 0, 32),
    num(prefix + "Padding", "内边距", 3, 0, 24),
    color("Outline", "描边颜色", "#000000"),
    num(prefix + "Stroke", "描边粗细", 0, 0, 6, 0.5),
    check(prefix + "Shadow", "阴影"),
    num(prefix + "Height", "行高", 130, 100, 250),
    num(prefix + "Spacing", "字间距", 0, -2, 12, 0.5),
  ];
}
export const subtitleCards = [
  {
    title: "播放与语言",
    fields: [
      check("subEnabled", "启用字幕增强"),
      select("subMode", "显示模式", "原生", ["原生", "自定义"]),
      select("subPolicy", "进入视频时", "跟随 YouTube", [
        "跟随 YouTube",
        "自动开启",
        "自动关闭",
      ]),
      select("subLanguage", "首选语言", "跟随 YouTube", [
        "跟随 YouTube",
        ...languages,
      ]),
      check("subTranslate", "自动翻译"),
      select("subTarget", "翻译目标", "zh-Hans", languages),
      check("subDual", "双语字幕"),
    ],
  },
  { title: "字幕工具", fields: [] },
  {
    title: "位置与预览",
    fields: [
      select("subPosition", "位置", "底部", ["底部", "顶部"]),
      num("subMargin", "边距", 8, 0, 80),
      select("subAlign", "水平对齐", "居中", ["居中", "左对齐", "右对齐"]),
      num("subWidth", "最大宽度", 90, 20, 100),
    ],
  },
  { title: "原文样式", fields: lineFields("subA") },
  { title: "译文样式", fields: lineFields("subB") },
];
export const groups: { title: string; fields: Field[] }[] = [
  { title: "字幕", fields: subtitleCards.flatMap((c) => c.fields) },
  {
    title: "评论弹幕",
    fields: [
      check("danmakuEnabled", "启用评论弹幕"),
      num("danmakuFontSize", "字号", 22, 14, 36),
      num("danmakuOpacity", "不透明度", 75, 20, 100),
      select("danmakuSpeed", "滚动速度", "normal", ["slow", "normal", "fast"]),
      select("danmakuDensity", "弹幕密度", "sparse", [
        "sparse",
        "normal",
        "dense",
      ]),
      select("danmakuArea", "显示区域", "half", ["quarter", "half", "safe"]),
    ],
  },
  {
    title: "音量与倍速",
    fields: [
      check("hoverPreviewPlayback", "鼠标悬停时播放视频", true),
      check("hoverPreviewMuted", "悬浮预览静音", true),
      check("volumeEnabled", "使用默认音量", true),
      num("volume", "默认音量 (%)", 50, 0, 100),
      check("wheel", "滚轮调整音量"),
      check("volumeRight", "调音量时须按住鼠标右键"),
      num("volumeStep", "音量步长 (%)", 5, 1, 100),
      num("boost", "音量增强倍率", 2, 1, 10, 0.1),
      num("bass", "低音增强 (dB)", 0, 0, 24),
      check("autoBoost", "自动启用音量增强"),
      check("speedEnabled", "覆盖原生倍速并应用默认倍速", true),
      num("speed", "默认倍速", 1, 0.07, 16, 0.01),
      num("speedStep", "倍速步长", 0.02, 0.01, 1, 0.01),
      {
        key: "speeds",
        label: "自定义倍速列表（逗号分隔）",
        type: "text",
        value: "0.25,0.5,0.75,1,1.1,1.25,1.5,1.75,2,3,4",
      },
      check("wheelSpeed", "Ctrl + 滚轮调整倍速", true),
      check("speedRight", "调倍速时须按住鼠标右键"),
      check("reverseWheel", "反转滚轮方向"),
    ],
  },
  {
    title: "画质与格式",
    fields: [
      check("qualityEnabled", "自动选择画质"),
      select("quality", "普通视频画质", "hd720", qualities),
      select("qualityPlaylist", "播放列表画质", "hd720", qualities),
      select("qualityEmbed", "嵌入与弹出画质", "medium", qualities),
      check("fullscreenQuality", "全屏时使用单独画质"),
      select("qualityFullscreen", "普通视频全屏画质", "hd1080", qualities),
      select(
        "qualityPlaylistFullscreen",
        "播放列表全屏画质",
        "hd1080",
        qualities,
      ),
      select("qualityEmbedFullscreen", "嵌入视频全屏画质", "hd1080", qualities),
      check("restoreQuality", "退出全屏恢复画质"),
      check("blockHfr", "限制为 30 FPS 以下（刷新后生效）"),
      check("blockWebm", "优先 MP4 / H.264（刷新后生效）"),
    ],
  },
  {
    title: "自动播放",
    fields: [
      check("disableAutoplay", "关闭自动播放下一个视频"),
      check("backgroundPause", "阻止后台标签页自动开始播放", true),
      check("foregroundPause", "也阻止前台标签页自动开始播放"),
      check("ignorePlaylists", "自动播放限制忽略播放列表", true),
      check("stopVideos", "阻止播放时同时停止加载"),
      check("pauseOtherTabs", "前台开始播放时暂停其他标签页"),
      check("ignorePopup", "忽略弹出播放器", true),
    ],
  },
  {
    title: "播放器与影院",
    fields: [
      check("mini", "滚动时启用小播放器", true),
      select("miniSize", "小播放器大小", "480x270", sizes),
      select("miniPosition", "小播放器位置", "top-left", [
        "top-left",
        "top-center",
        "top-right",
        "bottom-left",
        "bottom-center",
        "bottom-right",
      ]),
      select("popupSize", "弹出窗口大小", "640x360", sizes),
      check("theater", "自动启用剧场模式"),
      check("large", "自动扩大播放器"),
      select("expandMode", "扩大模式", "fit", ["fit", "wide"]),
      check("autoCinema", "自动启用影院模式"),
      check("cinemaResize", "影院模式联动播放器大小"),
      {
        key: "backdropColor",
        label: "影院遮罩颜色",
        type: "color",
        value: "#000000",
      },
      num("backdropOpacity", "影院遮罩不透明度 (%)", 85, 50, 100),
      check("blackBars", "保持视频黑边为黑色"),
    ],
  },
  {
    title: "外观与布局",
    fields: [
      check("openVideosInNewTab", "点击视频时在新标签页打开并切换"),
      check("hideComments", "隐藏评论"),
      check("hideChat", "隐藏聊天"),
      check("hideRelated", "隐藏相关推荐"),
      check("hideShorts", "隐藏 Shorts"),
      check("convertShorts", "将 Shorts 转为普通视频"),
      check("newestComments", "自动按最新排序评论"),
      check("hideCards", "隐藏信息卡与结束画面"),
      check("expandDescription", "自动展开简介"),
      num("videoColumns", "首页每行视频数（0 为原生）", 0, 0, 12),
      num("channelColumns", "频道每行视频数（0 为原生）", 0, 0, 12),
      num("shortColumns", "首页每行 Shorts 数（0 为原生）", 0, 0, 16),
      num("channelShortColumns", "频道每行 Shorts 数（0 为原生）", 0, 0, 16),
      num("postColumns", "每行帖子数（0 为原生）", 0, 0, 12),
    ],
  },
  {
    title: "滤镜",
    fields: [
      check("autoFilters", "自动应用滤镜"),
      num("brightness", "亮度 (%)", 100, 0, 200),
      num("contrast", "对比度 (%)", 100, 0, 200),
      num("saturation", "饱和度 (%)", 100, 0, 200),
      num("grayscale", "灰度 (%)", 0, 0, 100),
      num("sepia", "褐色 (%)", 0, 0, 100),
      num("inversion", "反色 (%)", 0, 0, 100),
      num("blur", "模糊 (px)", 0, 0, 20, 0.1),
      num("rotation", "旋转角度", 0, -180, 180),
      check("flip", "水平翻转"),
      check("flipY", "垂直翻转"),
    ],
  },
  {
    title: "主题",
    fields: [
      select("themeMode", "YouTube 网站主题", "native", [
        "native",
        "dark",
        "enhanced",
        "deep",
        "custom",
      ]),
      select("enhancedPreset", "增强主题变体", "Red", [
        ...enhancedPresets.map(([name]) => name),
        "free",
      ]),
      select("deepPreset", "DeepDark 风格变体", "Deep Dark", [
        ...deepPresets.map(([name]) => name),
        "legacy-oled",
      ]),
      num("themeHue", "自由配色色相", 350, 0, 359),
      select("themeVariant", "主题变体", "dark", [
        "dark",
        "dim",
        "midnight",
        "oled",
      ]),
      { key: "accent", label: "自定义强调色", type: "color", value: "#ff0033" },
      {
        key: "background",
        label: "自定义主背景",
        type: "color",
        value: "#111111",
      },
      {
        key: "surface",
        label: "自定义次背景",
        type: "color",
        value: "#181818",
      },
      {
        key: "hoverColor",
        label: "自定义悬停背景",
        type: "color",
        value: "#232323",
      },
      {
        key: "textColor",
        label: "自定义文字",
        type: "color",
        value: "#eff0f1",
      },
      {
        key: "mutedColor",
        label: "自定义次文字",
        type: "color",
        value: "#cccccc",
      },
      {
        key: "shadowColor",
        label: "自定义阴影",
        type: "color",
        value: "#000000",
      },
      check("customCssEnabled", "启用自定义 CSS"),
      code("theme", "自定义 CSS"),
    ],
  },
  {
    title: "工具栏",
    fields: [
      check("toolbar", "显示增强工具栏", true),
      select("toolbarPlace", "工具栏位置", "below", [
        "inside",
        "below",
        "fixed",
      ]),
      check("toolbarCentered", "居中工具栏", true),
      check("toolbarAutohide", "仅悬停时显示"),
      check("controlsVisible", "始终显示播放器内控件"),
      {
        key: "controls",
        label: "按钮顺序（逗号分隔，可在下方选择）",
        type: "text",
        value:
          "loop,reverse,boost,cards,cinema,size,popup,slower,speed,faster,filters,shot,settings",
      },
    ],
  },
  {
    title: "实验设置",
    fields: [
      check("blockModern", "阻止现代播放器界面实验（刷新后生效）"),
      check("blockUltraWide", "阻止超宽播放器实验（刷新后生效）"),
    ],
  },
  {
    title: "脚本与快捷键",
    fields: [
      code("customScript", "自定义 JavaScript"),
      check("autoScript", "页面载入时自动执行自定义脚本"),
      code(
        "shortcuts",
        "页面内快捷键 JSON",
        JSON.stringify(
          {
            slower: "Alt+ArrowDown",
            faster: "Alt+ArrowUp",
            normal: "Alt+Digit0",
            shot: "Alt+KeyS",
            cinema: "Alt+KeyC",
          },
          null,
          2,
        ),
      ),
    ],
  },
];
// The language picker is always available in the panel header.
export const languageField = select("uiLanguage", "界面语言", "auto", [
  "auto",
  ...Object.keys(languageNames),
]);
export const fields = [languageField, ...groups.flatMap((g) => g.fields)];
export type Settings = Record<string, Value>;
export const defaults: Settings = Object.fromEntries(
  fields.map((f) => [f.key, f.value]),
);
export function normalize(raw: unknown, strict = false): Settings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error(t("配置必须是 JSON 对象"));
  const input = { ...(raw as Record<string, unknown>) };
  if (input.filter !== undefined && input.brightness === undefined)
    input.brightness = input.filter;
  if (input.stopAutoplay !== undefined && input.foregroundPause === undefined)
    input.foregroundPause = input.stopAutoplay;
  // Missing preset keys in an existing theme retain the old hue/OLED output.
  if (
    (input.themeMode === "enhanced" || input.themeHue !== undefined) &&
    input.enhancedPreset === undefined
  )
    input.enhancedPreset = "free";
  if (
    (input.themeMode === "deep" || input.themeHue !== undefined) &&
    input.deepPreset === undefined
  )
    input.deepPreset = "legacy-oled";
  const out = { ...defaults };
  for (const f of fields) {
    const val = input[f.key];
    if (val === undefined) continue;
    let valid = typeof val === typeof f.value;
    if (f.type === "number" || f.type === "range")
      valid =
        valid &&
        Number.isFinite(val) &&
        Number(val) >= Number(f.min) &&
        Number(val) <= Number(f.max);
    if (f.options) valid = valid && f.options.includes(String(val));
    if (f.type === "color") valid = valid && /^#[\da-f]{6}$/i.test(String(val));
    if (!valid) {
      if (strict) throw new Error(t("配置项无效：{field}", { field: label(f.label) }));
      continue;
    }
    out[f.key] = val as Value;
  }
  const speedList = String(out.speeds).split(",").map(Number);
  if (
    !speedList.length ||
    speedList.some((v) => !Number.isFinite(v) || v < 0.07 || v > 16)
  )
    throw new Error(t("倍速列表必须介于 0.07 至 16"));
  let shortcuts: unknown;
  try {
    shortcuts = JSON.parse(String(out.shortcuts));
  } catch {
    throw new Error(t("快捷键必须是 JSON 对象"));
  }
  if (
    !shortcuts ||
    typeof shortcuts !== "object" ||
    Array.isArray(shortcuts) ||
    Object.entries(shortcuts).some(
      ([key, v]) =>
        (!commands[key] &&
          !(key.startsWith("quality:") && qualities.includes(key.slice(8)))) ||
        typeof v !== "string",
    )
  )
    throw new Error(t("快捷键动作或按键无效"));
  const keys = Object.values(shortcuts).filter(Boolean);
  if (new Set(keys).size !== keys.length) throw new Error(t("快捷键重复"));
  out.controls = String(out.controls)
    .split(",")
    .filter((k) => commands[k])
    .join(",");
  return out;
}
export function parseBackup(text: string): Settings {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(t("备份不是有效的 JSON"));
  }
  if (raw?.version !== undefined && raw.version !== 1)
    throw new Error(t("不支持的配置版本"));
  return normalize(raw?.settings ?? raw, true);
}
