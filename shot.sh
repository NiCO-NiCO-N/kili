#!/bin/bash
# 单帧截图：shot.sh 输出名 [额外参数...]
OUT="$1"; shift
EXTRA=""
HAS_STEPS=0; HAS_SCALE=0
for a in "$@"; do
  EXTRA="$EXTRA&$a"
  case "$a" in
    steps=*) HAS_STEPS=1 ;;
    scale=*) HAS_SCALE=1 ;;
  esac
done
DEF=""
[ "$HAS_STEPS" -eq 0 ] && DEF="$DEF&steps=44"
[ "$HAS_SCALE" -eq 0 ] && DEF="$DEF&scale=0.75"
UD="/c/Users/xin/AppData/Local/Temp/edge-$(date +%s%N)"
timeout ${SHOT_TMO:-110} "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  --headless=new --disable-gpu --enable-unsafe-swiftshader --use-angle=swiftshader \
  --user-data-dir="$UD" \
  --screenshot="C:/Users/xin/.agnes/temporary/2026-11-25/20261125_2/work/Mana3D//$OUT" \
  --window-size=900,580 --virtual-time-budget=1400 \
  "file:///C:/Users/xin/.agnes/temporary/2026-11-25/20261125_2/work/Mana3D/index.html?still=1$DEF$EXTRA" 2>&1 | grep -i "written\|Uncaught\|ERROR:.*shader" | head -3
# headless Edge 截完不一定退出，而它是**软件渲染**：残留进程每个都在吃 CPU。
# 攒到十几个之后单帧从 50 秒掉到 110 秒以上，表现是"超时 + 空图 + 看起来像新代码变慢"。
# 用 taskkill 而不是按命令行过滤：从 bash 调 powershell 会被安全策略挡掉（静默失败），
# 而超时只杀掉父进程 ⇒ 管道不关、整个脚本挂住（这个坑比慢本身更难查）。
taskkill //F //IM msedge.exe >/dev/null 2>&1
