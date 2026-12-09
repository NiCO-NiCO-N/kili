#!/bin/bash
# 单帧截图：shot.sh 输出名 [额外参数...]
OUT="$1"; shift
EXTRA=""
for a in "$@"; do EXTRA="$EXTRA&$a"; done
UD="/c/Users/xin/AppData/Local/Temp/edge-$(date +%s%N)"
timeout 110 "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  --headless=new --disable-gpu --enable-unsafe-swiftshader --use-angle=swiftshader \
  --user-data-dir="$UD" \
  --screenshot="C:/Users/xin/.agnes/temporary/2026-11-25/20261125_2/work/Mana3D//$OUT" \
  --window-size=900,580 --virtual-time-budget=1400 \
  "file:///C:/Users/xin/.agnes/temporary/2026-11-25/20261125_2/work/Mana3D/index.html?still=1$EXTRA&steps=44&scale=0.75" 2>&1 | grep -i "written\|Uncaught\|ERROR:.*shader" | head -3
