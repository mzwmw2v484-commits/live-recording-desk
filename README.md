# 直播录制台

![直播录制台的天台电台像素风封面](preview/cover.png)

**在 Mac 上录制抖音或快手直播，按弹幕时间码找回现场。** 录完一场后，录像、弹幕、在线人数和互动指标都在同一个场次目录里。适合自己开播、值班录制和下播复盘。

## 下载安装

| 使用方式 | 下载 | 运行条件 |
| --- | --- | --- |
| 双击打开桌面录制台 | [下载 Mac 桌面版](https://github.com/mzwmw2v484-commits/live-recording-desk/releases/latest/download/live-recording-desk-macos-arm64.zip) | Apple 芯片 Mac，Google Chrome 安装在「应用程序」中 |
| 请 WorkBuddy 打开录制台 | [下载 WorkBuddy 技能包](https://github.com/mzwmw2v484-commits/live-recording-desk/releases/latest/download/live-recording-desk.zip) | 本地 Mac、Google Chrome、Node.js 18+ |

桌面版解压后打开「直播录制台」，应用内置 Node.js。使用 WorkBuddy 时，进入「专家·技能·连接器 → 技能 → 添加技能 → 上传技能」，选择技能 ZIP。

## 下播后按弹幕找回现场

在 WorkBuddy 里说 **“打开直播录制台，我要录自己的直播。”** 使用 Mac 桌面版时，直接打开应用就能看到同一界面。

![直播录制台待机界面。顶部粘贴直播间链接，中部显示录制监视器和直播数据，底部是弹幕时间线。](preview/live-desk.png)

1. 粘贴**抖音或快手直播间**的官方链接或分享文字，点「打开直播间」。
2. 等直播开始播放，点「返回录制台 → 开始录制」。在 Chrome 中选刚打开的**直播标签页**，勾选**共享标签页音频**。
3. 下播时点「停止并保存」，保存完成后点「打开本场文件」。每场单独存到 Mac 的「影片 → 直播录制」。

**一次复盘怎么做？** 假设观众在副歌唱完时发来一句“再唱一遍副歌”。在本场的 `弹幕.csv` 搜这句话，把同一行的录像时间码带回播放器。想知道当时在线人数有没有变化，再看 `直播数据.csv` 里邻近的两条采样。

![示意时间线。一条弹幕发生在 00:18:42.380，可以回看录像 18 分 42 秒，并对照 18 分 40 秒和 18 分 45 秒附近的指标记录。](preview/recording-timecode.png)

录像按浏览器支持的编码保存为 MP4 或 WebM。弹幕时间按本机收到消息的时刻记录，指标约每 5 秒采样，平台未提供的指标留空。[查看文件字段和录制排查方法](docs/guide.md#录完一场会留下哪些文件)

[完整使用手册](docs/guide.md) · [Skill 说明](SKILL.md) · [发布与下载](https://github.com/mzwmw2v484-commits/live-recording-desk/releases/latest)

**#大冰的小屋**
