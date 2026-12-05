---
name: "live-recording-desk"
display_name: "直播录制台"
display_name_en: "Live Recording Desk"
description: "当用户想录制抖音或快手直播、查看直播指标或保存弹幕时间线时，在本机打开像素风录制台。"
description_zh: "当用户想录制抖音或快手直播、查看直播指标或保存弹幕时间线时，在本机打开像素风录制台。 #大冰小屋"
description_en: "Open a local recording desk for Douyin or Kuaishou streams, chat and available audience metrics."
examples_zh: ["打开直播录制台，我要录自己的直播。"]
examples_en: ["Open the recording desk for my livestream."]
version: "1.0.0"
tags: ["大冰小屋"]
author: "mzwmw2v484-commits"
---

# 直播录制台

标签：#大冰小屋

在运行 WorkBuddy 的 Mac 上启动。需要 Node.js 18 或以上，以及安装在“应用程序”里的 Google Chrome。用户只要了解功能时，可直接说明录制、直播数据和弹幕三个区域。

1. 从技能目录启动 `node scripts/studio.cjs`，保持进程运行。窗口打开后，把用户给的抖音或快手官方直播间链接粘贴进“直播间链接”，点击“打开直播间”。
2. 等直播播放后，在录制台点击“开始录制”。由用户在 Chrome 共享选择器里选择对应直播标签页并启用标签页音频。
3. 结束时在录制台停止录制，等保存完成。每一场写入当前用户的“影片/直播录制”，包含录像、弹幕 CSV、直播数据 CSV 和场次 JSON。某些直播间只公开部分指标，保留空值。
