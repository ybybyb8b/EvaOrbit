# 本批新增字体与恢复方式

- 昭源环方 Chiron GoRound TC Regular v1.000，官方 OTF/ChironGoRoundTC-400R.otf，未修改字形或二进制，仅改本地文件名。SHA-256 5330c47b9ede3965ce19dbc77aaea5ea71a3ba8bc80e3d79d16f8c8a7bd92fc1，Git blob c16a24b0696ac34df75ce08bf35487a6d6f6c04d 与官方 v1.000 树一致。来源 https://github.com/chiron-fonts/chiron-go-round-tc/tree/v1.000 ，SIL OFL 1.1 全文随 src/app/fonts/chiron-goround-OFL.txt 与 public/licenses/chiron-goround-OFL.txt 提供。
- 霞鹜新致宋＋ LXGW Neo ZhiSong Plus v1.066，官方 release LXGWNeoZhiSongPlus.ttf，未修改二进制，仅改本地文件名。SHA-256 279c973effc2811a827713ffa12706d556cab10b5067c0728400bf9e464f7008，与官方 release digest 一致。来源 https://github.com/lxgw/LxgwNeoZhiSong/releases/tag/v1.066 ，IPA Font License 1.0 全文随 src/app/fonts/lxgw-neo-zhisong-IPA.txt 与 public/licenses/lxgw-neo-zhisong-IPA.txt 提供。

外观设置中提供许可、来源和原版字体恢复说明。若用户希望恢复原始 IPA 字体，可从 https://moji.or.jp/mojikiban/font/ 获取 IPAmj Mincho 的 TTF，在源码中替换 src/app/fonts/lxgw-neo-zhisong-plus.ttf 并保留本地文件名、许可，重新构建 Web；Native Host 按既有签名链重新构建、重签并覆盖安装。无需卸载、清除数据或改变签名权限。原版为日文字形，与中文显示存在差异。
