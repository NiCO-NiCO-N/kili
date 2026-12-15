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
DIR="C:/Users/xin/.agnes/temporary/2026-11-25/20261125_2/work/Mana3D"
PAGE="${SHOT_PAGE:-index.html}"   # 金标对照时可指向旧版拷贝（_old.html）
UD="/c/Users/xin/AppData/Local/Temp/edge-$(date +%s%N)"
rm -f "$DIR/$OUT"
timeout ${SHOT_TMO:-140} "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  --headless=new --disable-gpu --enable-unsafe-swiftshader --use-angle=swiftshader \
  --user-data-dir="$UD" \
  --screenshot="$DIR/$OUT" \
  --window-size=900,580 --virtual-time-budget=1400 \
  "file:///$DIR/$PAGE?still=1$DEF$EXTRA" >/dev/null 2>&1
# 新版 Edge 的启动器会把浏览器进程 detach 出去、自己立刻返回（实测 0.1s）——
# 所以不能等进程退出，要轮询输出文件出现且大小稳定。SHOT_TMO 是上限（秒）。
N=0
while [ $N -lt ${SHOT_TMO:-140} ]; do
  if [ -f "$DIR/$OUT" ]; then
    s1=$(stat -c %s "$DIR/$OUT" 2>/dev/null || echo 0)
    sleep 1
    s2=$(stat -c %s "$DIR/$OUT" 2>/dev/null || echo 0)
    if [ "$s1" = "$s2" ] && [ "$s1" -gt 0 ]; then break; fi
  fi
  sleep 1
  N=$((N + 1))
done
# headless Edge 截完不一定退出，而它是**软件渲染**：残留进程每个都在吃 CPU。
# 攒到十几个之后单帧从 50 秒掉到 110 秒以上，表现是"超时 + 空图 + 看起来像新代码变慢"。
# 用 taskkill 而不是按命令行过滤：从 bash 调 powershell 会被安全策略挡掉（静默失败），
# 而超时只杀掉父进程 ⇒ 管道不关、整个脚本挂住（这个坑比慢本身更难查）。
taskkill //F //IM msedge.exe >/dev/null 2>&1
if [ -f "$DIR/$OUT" ]; then echo "ok $(stat -c %s "$DIR/$OUT") $OUT"; else echo "FAIL $OUT"; fi
