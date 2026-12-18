# PLAN_diverge.md — 从「一种光的九种形状」到「几种物质」

> 用户原话：「目前魔法还是一些简单的光效，各类趋同，有什么方法让其分化，plan」。
> 上一份 `PLAN_magic.md` 回答的是「像不像魔法」（身体 / 时间 / 世界）。
> 这一份只回答一句：**为什么九种形状看起来是一类东西，怎么分成几类。**
> 纪律照旧：形态一个都不许写；新东西必须能 `?xxx=0` 逐像素回到上一版。

---

## 0. 一句话

九种形状，**同一种光**。

`variety.py` 早就量过：形状不共线（八预设两两形状距离均值 0.709，0/28 对 < 0.08）。
所以「趋同」不是形状造成的，是**材质只分到「色偏」为止**：

| 层 | 现在有几种 | 实测 / 代码 |
|---|---|---|
| 材质（相态） | 2 种（晶、浆）+ 一个 0.27 的流 | 盘=涡=焰 相态向量同为 0.20/0.65/0（L1 = 0.00） |
| 光与物质的关系 | **1 种** | 都是 `col += trans·em·a·shade·(0.42+1.70·rim)`，相态只乘色 |
| 几何 | 1 个族 | 整圈壳 × **贯穿所有半径**的角向谱（`ang` 与 r 无关） |
| 噪声 / 色带 / 时间 | 各 1 种 | 一个 `turb`、一条冷↔热 ramp、一条 pulse+decay |

**分化 = 让渲染方程本身在这四处各分叉一次**，并且分叉由墨迹测出来。

---

## 1. 先量：九样东西，几种「东西」？

`tools/measure_probe.js`（本轮新增）：从 index.html 抠出 `measureInk` 与九个生成器，
在 node 里跑**同一段字符串**（不是 python 复刻）。和面板读数同源。

### 1.1 相态向量塌了

| 预设 | 晶 / 浆 / 流 | Σ相 | 中性气体 |
|---|---|---|---|
| 环 | 0.30 / 0.00 / 0.00 | 0.30 | 0.70 |
| 盘 | 0.20 / 0.65 / 0.00 | 0.85 | 0.15 |
| 三瓣 | 0.85 / 0.00 / 0.00 | 0.85 | 0.15 |
| 涡 | 0.20 / 0.65 / 0.00 | 0.85 | 0.15 |
| 椭圆 | 0.47 / 0.00 / 0.00 | 0.47 | 0.53 |
| 法阵 | 0.15 / 0.00 / 0.00 | 0.15 | 0.85 |
| 羽流 | 0.01 / 0.00 / 0.27 | 0.28 | 0.72 |
| 焰 | 0.20 / 0.65 / 0.00 | 0.85 | 0.15 |
| 双子 | 0.78 / 0.00 / 0.00 | 0.78 | 0.22 |

相态向量 L1 距离：**盘 ↔ 涡 ↔ 焰 = 0.00**（三个预设一种物质）；
三瓣 ↔ 双子 0.07；环 ↔ 法阵 0.15、环 ↔ 椭圆 0.17；羽流最近的一个是法阵 0.41。

三条原因，都是掉在代码里的：

1. **流相不可达。** `wFlu = clamp((fillCov−0.30)/0.25) × clamp((0.55−stress)/0.40)`，
   而 `stress = clamp(curv/2.6, 0, 1)`（index.html:2920, 2943）。
   要把中心填满就得绕圈 ⇒ curv ↑ ⇒ stress 封顶 1 ⇒ 第二因子恒 0。
   实测：盘 fillCov 1.00 / curv 2.82 / stress 1.00 ⇒ wFlu = 0。
   九个预设里只有羽流（fillCov 0.79 / curv 1.15 / stress 0.44）漏出 0.27。
2. **应力饱和，晶/浆退化成只分辨「闭合」。** curv ≥ 2.6 的五个预设
   （盘 2.82、三瓣 4.02、涡 2.93、焰 3.54、双子 3.32）stress 全是 1.00 ⇒
   `wCry` 的第一因子恒 1，`wPla` 的第一因子恒 1。三态里两个只由「闭不闭合」一项区分。
3. **中性气体占大头。** Σ相 只有 0.15–0.85，剩下的份额是「无色相热气体」——
   那就是 P11 之前的旧材质。法阵 0.85 / 羽流 0.72 / 环 0.70 / 椭圆 0.53，
   九个里四个一半以上还是旧东西。

### 1.2 相态只改颜色，不改光

```glsl
// index.html:782-815  phaseTint()
vec3 crystal = c * vec3(0.58, 0.88, 1.38);
crystal *= mix(0.42, 1.40, edge);
crystal = mix(crystal, crystal.zxy, 0.42 * rim);
c = mix(c, crystal, uPhase.x);          // 三相同样是"乘色"
```

输入 `c` 是 `emission()` 出来的颜色，输出还是「同一个 `emission()` 的另一种色偏」。
三相共用同一个 `a`、同一个 `shade`、同一个 `(0.42 + 1.70 * rim)`（:1375）。
`PLAN_magic` P11.2 的验收写的是「三种相态的**边缘色相直方图峰位**不同」——
这条从来没量过；现在看，量出来也只是「色偏不同」，不是「物质不同」。

### 1.3 场是「可分」的：任何墨迹都变成绕中心的星形云

```glsl
sum += uWeight[b] * g * ang * pol;      // index.html:1071
```

`g` 的径向剖面只依赖 `rprof`；`ang` 只依赖 θ（16 阶角向谱，**与半径无关**，:986–994）；
`pol` 只依赖 φ；DCT 项同样乘 `ang`（:1106）。
唯一把 θ 和 r 耦合起来的是壳半径的摆动 `wob = 1 + 0.17·lobeS·0.6 + 0.14·lobeHi`（:1044）——
但它让**整条壳**同起同落，不是「辐条只出现在某个半径带里」。
⇒ 任何墨迹都被表达成「几个整圈壳 + 一条贯穿所有半径的角向谱」。
墨迹的**拓扑**（哪根辐条在哪个半径上）在测量时就被压掉了。

后果：法阵（三圈 + 8 根辐条）→ 一朵 8 瓣花；涡（双臂螺旋）→ 一个带旋的毛球。
这不是趋同的主因（形状数字不共线），但它是「所有剪影都是同一个族」的原因：
无论画什么，场都是「一个中心 + 一个径向剖面 × 一个角向谱」。

### 1.4 一套噪声、一条色带、一条时间曲线

- 噪声：只有一个 `turb`（:731），固定两个尺度（2.6/5.0、5.5/11.0，:1015–1016）；
  `grain` 只改幅度（0.16–0.86）。九张图是同一种噪点的九种密度。
- 色：`emission()` 是一条冷↔热 1 维 ramp（:740–772），heat < 0.45 的六个预设
  （环 0.40、椭圆 0.41、法阵 0.17、涡 0.22、羽流 0.30、双子 0.41）全落在同一段冷端蓝紫上。
- 时间：脉幅/频率随 bond、cont 变，但曲线仍是同一条（P12 的形状）。

**结论：几何给出四种「形」，材质只给出两种「物」，光只有「一种」。**

---

## 2. 方法菜单（六条，按「动了哪一层」分）

| # | 方法 | 动什么 | 成本 | 预期 | 风险 |
|---|---|---|---|---|---|
| M1 | 相态判据去共线 | JS 测量 | 极小（20 行） | 三相可达，中性气体清零 | 需要重新过 9×3 列联表 |
| M2 | 相态 = 光学模型 | shader 每步 +~20 指令 | 中 | **最大**：三种「光与物质的关系」 | 要重新调参；帧时 |
| M3 | 纹理按相分家 | shader 噪声取样 | 小 | 中：消灭「同一种噪点」 | 与 grain 的测量来源要对齐 |
| M4 | 径角耦合（2D 谱） | 测量 + shader | 中 | 大：法阵像法阵，螺旋露出臂 | 角向循环翻倍 |
| M5 | 沿墨迹的印迹场 | 烘焙 2D 纹 + 采样 | 中 | 最大（形状） | 容易变成「2D 贴片」 |
| M6 | 时间 / 色相按相分化 | JS + shader | 小 | 中：第一眼是颜色与节奏 | 别变成手调旋钮 |

### M1 · 相态判据去共线
换成三个**互相正交**的墨迹不变量，并把份额归一（取消「中性气体」默认）：

```js
// 三个互相正交的不变量：回路 / 连续 / 覆盖（都用已有读数）
const loop = sm01((0.30 - gapMin) / 0.16) * sm01((0.42 - aim) / 0.20);
const open = 1 - loop;
const wCry = loop * (0.55 + 0.45 * struct);      // 闭合 + 有结构 → 晶
const wPla = open * sm01((cont    - 0.15) / 0.30); // 开放 + 连续谱 → 浆
const wFlu = open * sm01((fillCov - 0.20) / 0.40); // 开放 + 铺满   → 流
const k = 1 / Math.max(1e-6, wCry + wPla + wFlu);
phase = [wCry * k, wPla * k, wFlu * k];           // Σ = 1
```

代入九个预设（用目前读数预测）：晶 = 环 / 三瓣 / 椭圆 / 法阵 / 双子；
流 = 盘 / 焰；浆 = 涡；羽流 = 浆 0.5 + 流 0.5。
`盘` 与 `焰` 仍同为流相 —— 这是对的：**一滩与另一滩的区别在形状，不在物质。**

### M2 · 相态 = 光学模型（这一条是主体）
每相一组光学系数：**发射 / 吸收 / 镜面 / 边界锐度**，全部作用在渲染方程里，不再乘色。

| | 发射 | 吸收 | 镜面 | 边界 | 读起来是 |
|---|---|---|---|---|---|
| 晶 | 低（只在边缘/裂隙） | 高（内部暗） | 高（pow 32 + 菲涅尔） | **硬**（阈值带 0.1） | 固体（冰 / 玻璃） |
| 浆 | 全部 | 0 | 0 | **无**（没有面） | 纯光（电弧） |
| 流 | 中 | 中 | 低而宽 | 软（密度^0.6） | 液体（厚、浊、透） |

- 晶的高光用**已有的梯度法线**（P11 的 `nrm`，:1338–1363）算 `pow(max(dot(nrm,H),0),32)` +
  `pow(1−|dot(nrm,rd)|, 3)` 菲涅尔 —— 成本只是十几条指令，因为法线本来就算了。
  注意 `nrm` 现在在 `if (uNrm > 0.5 && d > 0.06)` 块里（:1338），要提到块外。
- 浆把 `shade` 置 1（发光体不需要被照亮）—— 现在所有相都吃同一个 `shade`，这是「都有身体」的根。
- 流的亚表面：`em *= mix(1.0, 0.45 + 0.9*trans, uPhase.z)` —— 厚处深、薄处透
  （`trans` 已经在循环里，零新变量）。

### M3 · 纹理按相分家
- 晶：胞状（facet）—— 低频、块面、等值面像切面；
- 浆：丝状 —— 现有 `wisp = pow(n, sharp)` 往高频拉、加时间项（相态里已有一段 `turb` 竖丝）；
- 流：低频、慢。
频率/风格由相位给，幅度仍由 `grain`（已测）给。

### M4 · 径角耦合（2D 谱）
把角向谱按 K 个半径带各测一组 → `A_m(r)`，shader 里 `ang` 随半径插值。
- 结果：辐条只在它自己的半径带里（法阵的 8 根只出现在 0.30→0.78），外圈是纯环。
- 成本：切比雪夫递推不变的 `c_m,s_m`，每阶多乘 1–2 个带的系数。
- 金标：`?rband=0` 回到全局谱（逐位）。

### M5 · 沿墨迹的印迹场
JS 把墨迹栅格化成 2D 距离/密度图（256²，1 通道），传 texture；
shader 在 `q` 的墨迹平面投影取样 `trace(p)`，乘 `exp(−(q.y/厚度)²)` 作为场的**一个新分量**。
- 结果：法阵真的长得像法阵（圈 + 辐条），螺旋真的是一条臂。
- 风险：容易变成「贴上去的剪影」，破坏体积感 —— 所以放最后，且要有 `?trace=0`。

### M6 · 时间 / 色相按相分化
- 色相：每相一个锚（晶 = 青白、浆 = 品红紫、流 = 琥珀），`heat` 在族内调温度。第一眼是颜色。
- 时间：晶慢而稳、浆快而抖、流慢而涌（`pulseAmp/pulseRate` 按相加权）。
- 这条是 `// LOOK:` —— 色相锚是审美判断，和 bloom 一样要标出来，不冒充测量。

---

## 3. 分期

### P16 · 相态判据去共线（M1）
- 只动 `measureInk` 的相态三行 + 读数面板。不碰 shader。
- 验收：3×9 列联表，三相各 ≥ 1 个主相，且**盘/涡/焰 不再相同**（L1 > 0.5）；
  中性气体 ≤ 0.15。
- 金标：`?phase=0` 与上一版逐像素 0 差异（它本来就绕开相态）。
- 成本：0（纯 JS）。

### P17 · 相态 = 光学模型（M2）
**这一期的目标只有一句：「晶」看起来是固体，「浆」看起来是光，「流」看起来是水。**
- 子项：① 每相 `(emW, abW, spW, edgeK)` 四个系数；② 晶的镜面 + 菲涅尔（用已有 `nrm`）；
  ③ 浆 `shade = 1`；④ 流的 `mix(…, trans)` 亚表面；⑤ 边界硬度。
- 验收（截图可量）：同相内 3 个预设的某特征相近，跨相不同：
  - 晶的高光密度 ≫ 浆/流（阈值待基线）；
  - 边缘锐度 p95：晶 > 流 > 浆；
  - 色相直方图峰位：三相两两差 ≥ 30°。
- 金标：`?phase=0` 回到 P16 的画面逐像素 0 差异。
- 风险：帧时（SwiftShader 上每步 +20 指令 × 96 步）—— 先量基线再改。

### P18 · 纹理按相分家（M3）+ 色相锚（M6）
- 晶胞状、浆丝状、流低频；色相锚按相。
- 验收：高频能量占比：浆 ≥ 2× 流；色相峰位固定成三簇。
- 金标：`?tex=0`。

### P19 · 径角耦合（M4）—— 可选
- 只有前两期做完还不够「像自己」时才做。
- 验收：法阵的 m=8 能量在 r > 0.80 处下降 ≥ 50%（现在辐条一直伸到外围）。
- 金标：`?rband=0`。

### P20 · 收口
- `tools/diverge_probe.py`：九张静帧的特征表 + 两两距离矩阵（见 §4）。
- 把 P15 欠的三件并掉：曝光归一（1.05–2.6 → 由测得的通量给）、hash 种子（「是这一次」）、
  `?xxx=0` 兼容分支收进诊断开关。
- 记分板：五条代理量第一次全量（P11 到现在只实测过第 2 条）。

---

## 4. 「分化」怎么量

两层，都不靠眼睛：

**材质层（不用渲染）**：九元相态向量两两 L1。
- 现在：最小值 0.00（盘涡焰），且 4/9 中性气体 > 0.5。
- 目标：相同相 = 0，不同相 > 0.6；中性气体 ≤ 0.15。

**渲染层（`tools/diverge_probe.py`，新）**：九张 900×580 静帧（同 cam、同曝光），每张四/五个特征：
| 特征 | 怎么算 | 抓的是 |
|---|---|---|
| `hue` | 色相直方图峰位 | 色相 |
| `spec` | 高亮 + 高梯度像素的占比 | 有没有「面 / 高光」 |
| `edge` | 梯度幅值 95 分位 | 边界硬不硬 |
| `hf` | ‖图 − 3×3 模糊‖² / ‖图‖² | 纹理碎不碎 |
| `turn` | 径向亮度剖面的转折数 | 有没有内部结构（复用 time_probe 的算子） |

两两距离取五个特征各自归一后的欧氏距离。
验收不是「越大越好」这种空话，而是**分簇**：三个相各成簇，簇内距离 < 簇间距离 × 0.6。
先量 P16 的基线、P17 后复量，报增量。

---

## 5. 不做什么

- **不加预设、不加图案**。九种形状已经够；缺的是「物」。
- **不让相态变成 UI 手选**。判据必须从墨迹来；出错了修判据，不加滑杆。
- **不做「每相一个专属粒子特效」**。M5 的印迹是场的一个分量，不是换一套系统。
- **不为好看破坏已有的金标**。每条新开关都先证明 `=0` 时逐像素回到上一版。

---

## 6. 风险

| 风险 | 说明 | 退路 |
|---|---|---|
| 帧时 | M2 每步 +~20 指令 ÷ 96 步；SwiftShader 上可能翻 1.5 倍 | `?phase=0`；晶的镜面只在 `d>0.06` 算 |
| 「光学模型」看起来塑料 | 镜面太硬会像塑料球 | 菲涅尔强、镜面窄；先只给晶 |
| 流相仍只有一个墨迹 | 九个预设里「填满而不绕」的墨迹只有羽流勉强 | P16 的列联表先摆出来；缺就补一个有代表性的墨迹（如横划） |
| 可分性改动打破既有画面 | M4 改变 ang 的语义 | `?rband=0` 全局谱 |
| 「分化」变成新的手调 | 六条方法里 M6 的色锚、M2 的系数都是人定的 | 全部标 `// LOOK:`，和 exposure/bloom 一个待遇 |

---

## 7. 顺序与理由

**P16 → P17 → P18 →（P19）→ P20**

- **P16 先做**：零成本，而且不做它 P17 就没有东西可应用 —— 三相里一相是空的，
  另两相只由「闭不闭合」分，盘/涡/焰 是同一种物质。
- **P17 是主体**：现在「相态只改颜色不改光」，这一条改了，
  才第一次有「三种东西」而不是「一种光换三个色」。
- **P18 跟着**：噪声和色相是「第一眼」的信号，但要让 P17 先定出「物质」，
  否则纹理和颜色分家了也对不上。
- **P19 可选**：形状语法是「像自己」的问题，不是「分化」的问题。
- **P20 收口**：没有记分板的改动通不过验收；五条代理量里第 4 条（有种类）第一次真量。

---

*一句话：前十四期让九种形状**长得不一样**；这份 plan 让它们**不再是同一种东西**。*

---

## 8. 结果（P16–P20 已落地）

四期全部做完（P19 径角耦合按 plan 是可选，未做）。每期都留了自己的开关：
`?phase=0` / `?tex=0` / `?seed=0` / `?expw=0`，关掉即逐像素回到上一期。

| 套 | 内容 | 分簇比（验收 < 0.6） | hf 浆÷流（验收 ≥ 2×） | 色相 晶/浆/流（验收两两 ≥ 30°） | 屏幕亮度极差 |
|---|---|---|---|---|---|
| p16 | 只做 P16 判据 | 1.02 ✗ | 1.12× ✗ | 275 / 255 / 25 → 20° ✗ | 1.65 |
| p17b | + P17 光学模型 | 0.79 ✗ | 1.61× ✗ | 245 / 255 / 25 → 10° ✗ | — |
| p18 | + P18 纹理与色相（`seed=0 expw=0`） | **0.50 ✅** | **2.90× ✅** | **205 / 275 / 25 → 70° ✅** | 1.97 |
| p20 | + P20 曝光归一 + 种子（默认档） | **0.58 ✅** | 0.96× ✗ | **205 / 285 / 25 → 80° ✅** | **1.03** |

（分簇比 = 簇内均值 ÷ 簇间均值；亮度极差 = 九预设屏幕平均显示亮度 max/min，同一 ROI 由 `tools/luma_probe.py` 量。）

### 8.1 P16 · 相态列联表（`tools/measure_probe.js`，与面板同源）

| 预设 | 晶 / 浆 / 流 | Σ | 中性气体 | 回路 / 连续 / 覆盖 |
|---|---|---|---|---|
| 环 | 1 / 0 / 0 | 1 | 0 | 闭合 → 晶 |
| 盘 | 0 / 0 / 1 | 1 | 0 | 开放 + 铺满 → 流 |
| 三瓣 | 1 / 0 / 0 | 1 | 0 | 闭合 + 结构 0.92 |
| 涡 | 0 / 1 / 0 | 1 | 0 | 开放 + 连续 0.55 |
| 椭圆 | 1 / 0 / 0 | 1 | 0 | 闭合 |
| 法阵 | 1 / 0 / 0 | 1 | 0 | 闭合 + 结构 0.65 |
| 羽流 | 0 / 0.5 / 0.5 | 1 | 0 | 开放，连续 0.44 / 覆盖 0.79 |
| 焰 | 0 / 0 / 1 | 1 | 0 | 开放 + 铺满 |
| 双子 | 1 / 0 / 0 | 1 | 0 | 闭合 |

盘 ↔ 涡 ↔ 焰 的 L1 从 **0.00 → 2.00**；九个中性气体全为 0（原 0.15–0.85）。
`盘` 与 `焰` 仍同属流相 —— 一滩与另一滩的区别在形状不在物质。

### 8.2 P17 · 相态 = 光学模型

- 每相 `(abW, emW, shW, edgeK)` 乘进渲染方程；`aP`（发射累积）与 `aT`（透射衰减）**必须分开**：
  第一版把「吸收」混进 `aP`，浆相 `abW = 0` ⇒ `aP = 0` ⇒ 整团消失。
- 实测（p17b，固定曝光）：`spec` 晶簇 0.008–0.023（法阵 0.0227）vs 浆/流 0.0004；
  `edge` 晶 ≈ 0.12 vs 浆/流 0.03（4×）。
- 金标 `?phase=0`（连同 `tex=0 seed=0 expw=0`）对上一版（9ec10c0）`pngdiff --xmax=600`：环、涡各 **0/348000、max=0**。

### 8.3 P18 · 纹理按相分家 + 色相锚

- 晶：噪声量化成 5 级台阶（胞状）；浆：高频 ×1.35、时间 ×2.6、sharp +2（丝状）；
  流：频率 ×0.55、时间 ×0.35（低频慢涌）。色相锚 205° / 275° / 25°，按**色度**混合（保亮度）62%；
  地面印子同步换锚（否则法阵在地上投一圈琥珀）。
- 实测：色相峰位差 70 / 110 / 180°；分簇比 0.79 → **0.50**；hf 2.90×。
- 金标 `?tex=0`（连同 `seed=0 expw=0`）对 P17 逐字节同（见 8.4）。

### 8.4 P20 · 曝光归一 + 种子

- **种子**：FNV-1a 哈希墨迹重采样点 → `seed ∈ [0,1)` → 噪声坐标平移 `(31.7, 17.3, 43.1)·seed`。
  同一笔逐位相同；微移 1e-4 即异（实测 0.6392 vs 0.4434）。
- **曝光归一**：48×30 探针**跑完整条管线**（世界层 → bloom → ACES/γ/暗角），只在和 `tools/luma_probe.py`
  相同的 ROI（900×580 上 x∈[4,596)、y∈[98,512)）取显示平均亮度，二分 14 次使 = `EXPO_TARGET 0.135`。
  - 线性通量归一不够：显示均值仍差 **1.60×**（ACES 把亮斑集中的那张压得更多）。
  - 只量场不够：屏幕均值差 **1.21×**（bloom / 地面 / 尘埃 / 暗角那几层探针没看见）。
  - 探针若取整块画布（含面板遮住的右三分之一）又差 **1.5×** ⇒ ROI 必须与验收量具一致。
- **地面随曝光**（`uExpG`）：地面光斑是场投到地上的光。不跟的话，法阵的曝光被二分一路压到
  **0.08** 才勉强碰到目标，画面变成「场几乎看不见、只剩地上三圈亮环」。
  跟了之后法阵落在 0.44，画面正常。
- 实测：九预设屏幕平均亮度极差 **1.97 → 1.03**；分簇 0.58；色相 80 / 100 / 180°。
- 金标 `?tex=0&seed=0&expw=0` 对 `_p17fix`：环、涡各 **sha1 相同（逐字节）**。

### 8.5 没做到的一条（不冒充通过）

- **hf 浆 ≥ 2× 流在等曝光下不成立**（0.96×）。p18 那套的 2.90× 有一半是盘/焰的手调曝光过曝
  把高频压平（显示域里 盘 的 hf 0.0017 是过曝平顶）；等曝光下盘/焰 的 hf 升到 0.0052–0.0060。
  另外 `hf` 量的是整幅显示域 —— 流相亮环边缘的一段台阶就贡献了它的高频，与纹理无关。
  试过把流相颗粒幅度压 55%（`ga *= 1 − 0.55·tF`）：hf 一点没动（0.0052 → 0.0052），证明 hf 不是颗粒在撑。
  结论：**纹理分家现在真正撑住的是色相（80°/100°/180°）与边缘（3.6×）**，hf 这条代理量废了。
- 分簇比在 P20 从 0.50 回到 0.58（仍 < 0.6 但余量很小）：曝光归一后 `spec` 的绝对阈值 0.72 几乎没人达到
  （0.0004–0.0010），该特征退化成噪声，分簇只剩 hue / edge / hf 在撑。
- 地面印子仍丢角向结构（P13 遗留）；HUD 里亮度系数仍标 `// LOOK:`。

### 8.6 P21 / P21.2 · 世界（`WORLD.md` W5，2026-12-15 / 16）

分化之后还有一层不是「另一个材质」，是**另一种存在**：场是魔法本身（源撤即灭），花是世界里
一个会自己走钟的东西。P21 把 `WORLD.md` 的规则层搬进 Mana3D，做 `?flower=0` 金标。

- **生成是后期魔法（P21.2，用户纠偏）**：P21 第一版把「点火」顺手写成「生成」（所有预设都开花）——错。
  点火 = 显现（场），世界账本一行不写；生成必须由**完整法阵**（测自墨迹：回路 ≥ 2 圈、开放笔 ≥ 2、有折 ≥ 3 瓣，
  `GENERATE_MIN`）**显式提交**：面板按钮 `#inkGenerate`（「以法阵施放 · 生成花」）或 `?cast=flower`。
  `measureInk` 第 5 节数每笔首尾闭合（`g < 0.30·rMean && g < 0.5·len`——短直开笔不算回路）→ `M.loops`；`generateCharter(M)` 列缺项；
  `worldReceive` 返回 bool、拒收写 `world.last`（含「地块已被占用」）、`ignite()` 不再调它。
  实测（`tools/flower_probe.js`）：九预设只有法阵过门槛（3 回路 / 8 开放笔 / 11 笔 / 8 瓣）——三瓣、椭圆 1 回路 0 开放笔；
  羽流 0 回路 5 开放笔；双子 2 回路 0 开放笔且无折；环/盘/涡/焰 0–1 回路、0–1 开放笔。Core 同步：`SpellMeasure.StrokeCount /
  ClosedLoops`、`WorldRules.CanGenerate`、`SpellWorld.Receive` 先过门槛（G11；`GoldenWorldTest` 63 条全绿，
  整包 759 ok / 0 FAIL）。
- **为什么是这三条（v9.1 理论，`magic_theory_v1.md §7.7` + `WORLD.md §4.4`）**：§7.5 跨过边界只带走谱 ⇒
  谱是量出来的，量不出来的结构交不出去。三条门槛合起来 = **2 闭（界 + 内里）+ 2 开（流：进 / 出）+ 1 折（分化）**：
  `ClosedLoops ≥ 2` ↔ 界（§7.1 闭合环成腔；两个腔才有"界里的界"）；`StrokeCount − ClosedLoops ≥ 2`（开放笔 ≥ 2；v9.1.1 已实现，见 `SIGIL_LANG.md §3.4`）↔ 流（§3.1 开放环流）+ 复合；
  `Petals ≥ 3` ↔ 长（结构分化；m=0/1/2 是圆 / 平移 / 拉伸，m≥3 才有多个等价瓣）。**是提交资格的必要条件，不是生命判据**（生命仍归 §3.2 + R1–R5，`Cap > 1` 在门槛之后）。
  （v9.2 加第四条：`NestDepth ≥ 2`（界里的界），见下方 v9.2 已落地。）
  可证伪（`tools/sigil_probe.js`，17 条 0 不符）：2 圈 + 3/4/5 臂 → 3/4/5 瓣；2 圈 + 2 臂（4 笔，最小）→ 4 瓣（m=2 的二次谐波）；
  法阵旋转 / 缩放 / 手绘抖动 / 换半径比仍 8 瓣；1 圈 + 8 臂 → `closed rings`；3 圈无臂、2 圈 + 1 笔三瓣 → `needs more strokes`；
  4 圈圆环 → `needs more strokes`（0 开放笔）；2 圈 + 2 半圆开口弧 → `no fold`；3 圈 + 1 笔闭三瓣（4 笔 4 回路 0 开放笔，旧门槛会误收）→ `needs more strokes`。
  Core `TheGateReadsStructureNotAName` 6 条（`SigilInk(rings, arms)` 参数化变体 + 两个 v9.1.1 夹具）。
- **语言化（`SIGIL_LANG.md`，2026-12-16）**：法阵读成图式数据流程序（解析 → 能力集合 → lowering）；三条门槛 = `C≥2 / P≥2 / A≥3`（v9.2 起四条，加 `N≥2`）。
  **P1/P2 已落地（v9.1.1）**：`tools/sigil_parse.js` 离线 parser（九预设 + 16 变体 **26/26**：`tree / C / P / A / caps / miss`，
  含边界「两并排圆 + 两臂」→ 接收但树无 `Nest`）；门槛第二条从总笔数 `≥ 4` 改成**开放笔** `StrokeCount − ClosedLoops ≥ 2`
  （Core `GenerateMinOpenStrokes` / JS `sigilCaps`），反例「3 圈 + 1 笔闭三瓣」按 `needs more strokes` 拒收，
  「no fold」对照换成「2 圈 + 2 半圆开口弧」。
- **v9.2 已落地（2026-12-16：P2.5 / P3 / P4，`SIGIL_LANG.md` v0.3）**：
  - **P2.5 嵌套门槛**：`measureInk` 5b 算 `M.nestDepth`（闭合笔包含链：≥ 80% 采样点在对方多边形内、取面积最小的父）与 `M.sealCount`（围住锚点 = 墨迹质心，P14 多核搬原点之前）；`GENERATE_MIN` 加 `nest: 2`、`seal: 1`；`sigilCaps` 返回 `C / P / N / A / S + ok + seal`；两并排圆 + 两臂（C2 P2 N1 A4 S0）→ 拒收 `rings within rings`（`sigil_parse.js` 26/26、`sigil_probe.js` 17 条 0 不符）；Core `SpellOperator.NestDepthOf / SealCountOf`、`WorldRules.GenerateMinNestDepth = 2`、`CanSeal`（G12）。
  - **P3 lowering 显式化**：`lowerManifest(M)` → FieldSpec（`ignite()` 显式调用，不写世界）；`lowerSigil(M, kind, opts)` → `{ok, ev, caps, traits}` 或 `{ok:false, why}`（Generate 查 `generateCharter`；Alter / Move / Destroy 查 `seal`，否则 `kind X`）；`castGenerate` / `castSeal` 经 `lowerSigil` → `worldReceiveEvent(ev)`；`worldReceive(M)` 成便捷入口。Core：`SigilLower.Manifest / Allows / TryLower`（G13）。
  - **P4 封**：`SealCount ≥ 1` ⇒ `Alter / Move / Destroy`；`world.plot` 加 `r / threshold / burned`，`world.plant` 加 `x / z / burned`；`worldReceiveEvent` 分派 Alter（`age += 8.0·payload`，有界 `wGrowth`）/ Move（目的地须在 `plot.r` 内）/ Destroy（荷 ≥ 阈值写 `plot.burned`，不可逆）；`stepPlant` 加 `plot.burned` 分支（花 `wiltPlant('burned')`）；URL `?seal=alter|move|destroy&pay=&destx=&destz=`；探针 `world_probe.js` P3/P4 段（法阵 S=3：Alter 0.6 荷 +4.8 s / Move (0.35,0) 接收、(2,0) `no destination` / Destroy 0.6 `burned`、0.1 `too weak`、羽流无封 `kind Destroy`、空地块 Alter `no target`）。Core `GoldenWorldTest` 89 条全绿 / 整包 785 ok。
- **v1.0 已落地（2026-12-16：`SIGIL_CORE.md` + `tools/sigil_core.js`，40 条全绿）**：v0.3 是「一个机制的类型系统」（caps 由整张图五个统计量查表、五个动词是 lowering 的 `kind`），v1 把**核心语言**与**标准库**分开 —— 核心 8 构造子（`loop / port / dot / tensor / nest / rep / seal / seal₁` + λ / let / 应用 / 库调用）、值（区域 / 线 / 原子 / 积 / 引用 / 谱 / 事件 / 闭包）、**类型 = 协议**（`Cradle` / `Sealable`）、求值纯 + `Refused(code,node)` 异常、效果只在 `World.receive`（世界 = REPL）；`manifest / generate / alter / move / destroy` 降为 `LIB` 函数、门槛 = `generate` 的协议守卫（次序 / 拒收码同 v0.3）；`ward` 示范新魔法只加 `LIB` + `World` 分支、核心不动。金标：**26 条 parser 树的结构 profile == `measureInk` 的 C/P/N/A/S**（26/26）、6 定律、13 守卫、15 世界、5 抽象；旧金标不变（`sigil_parse` 26/26、`sigil_probe` 17 条、Core 89 条 / 785 ok）。
- **v1.1 已落地（2026-12-16：`SIGIL_CORE.md` v1.1 + `tools/sigil_term.js` + `sigil_core.js`，45 条全绿）**：把语法收回墨迹 —— parser 直接产出图式项 `S`（`○ / ◎ / — / S⊗S / nest(r,S) / rep(m,S)`），核心直接消费，`pretty ↔ 项` 26/26 互逆；封是圈的性质（`◎`），S 是读数不是值类型；可画性律 = **封对包含向上封闭**（`nest(○,◎)` → `unrealizable: seal inside an unsealed ring`；`◎⊗◎`、`nest(◎,◎⊗◎)` 可画，S 可 > N）；λ/let/应用/库调用退到程序层 P（不可画，图式项是 P 的子集），没有线性端口约束；`Fill/Flip` 是读数、`Join` 未实现。金标：26/26 `prof == measureInk`、26/26 可画、26/26 互逆、9 定律、13 守卫、15 世界、5 程序层；旧金标不变（`sigil_parse` 26/26、`sigil_probe` 17 条、Core 89 条 / 785 ok）。
- **v9.5 例：创造元素 · 火焰（2026-12-16：`conjure`，`sigil_core.js` 54 条全绿）**：元素不是语法，是命名层（§15 / §22）；`S` 只写形态（焰夹具 = `—`，P1），新动词 = 库函数 + 事件 `Conjure` + 世界分支（核心 `ev()` 一行不改）：`conjure(—, "fire", 0.6)`；协议 `Emberable = P ≥ 1`（有流才有热；`环` → `no flow`）；世界查名录 `ELEMENTS`（只有火 `axis: true`，`heat 0.94 / bond 0.10`；`ice/water/steam/lightning/arcane` → `no axis`）；`plot.element = {kind, heat, bond, fuel, age}`；空地块 → `kindled`、再发 `occupied`、荷 0 → `no payload`、`burned` 后 → `burned`；F 组 9 条（`conjure(法阵,"fire",0.6)` 也放行，P8；`let 焰 = — in conjure(焰,"fire",0.6)`）。文档：`magic_theory_v1.md` v9.5（§7.7.5 + S48）、`SIGIL_CORE.md §5/§9`、`SIGIL_GRAMMAR.md §11`。
- **v9.6 可拓展性：动词不增长（2026-12-16：`sigil_core.js` 60 条全绿）**：库只有一个 `cast(name, v, …)`；协议是阈值表数据 `PROTOS`（`Cradle / Sealable / Emberable`）；法术是名录 `CATALOG` 的一行 `{proto, need, args, steps, reply}`，`steps` 只由六个世界原语组成（`spawn / set / add / move / burn / if`）；世界只认「槽 + 属性 + 原语」，不认法术名；`LIB.x` 只是 `cast` 的别名。加一个法术 = 加一行（G 组实测：临时一行 `CATALOG.Blight` 无函数可调用 → `blighted`、`kind Blight`、`no target`），加一个元素 = `ELEMENTS` 加一行；只有新原语 / 新读数才改代码。文档：`magic_theory_v1.md` v9.6（§7.7.6 + S49）、`SIGIL_CORE.md` v1.2（§5）、`SIGIL_GRAMMAR.md §11`。
- **v9.7 世界是数据，法阵是调参，逻辑写在读数上（2026-12-17：`sigil_core.js` 78 条全绿）**：`dials(prof)` = `rings=C/3, flow=P/8, depth=N/3, fold=A/8, seal=S/3`（**法阵 = 满刻度 (1,1,1,1,1)**；`—` = (0,1/8,0,0,0)；环 = (1/3,0,1/3,0,1/3)）；`KINDS` 物品 = 规格公式 `when` + `init`（fire / wind / ice / stone / crystal）；`make(v, pay)` **不带名字**（取代 v9.5 的 `conjure`），按调参唯一匹配（0 个 → `no kind`，多个 → `ambiguous`）；实测 `—` → fire、环 → ice、三瓣/椭圆 → crystal、羽流 → wind、双子 → stone、法阵 → `no kind`；逻辑 `atom / ∧ / ∨ / ¬` 写在读数上（`flow≥1/4` = 至少两条开放笔、`fold≥3/8` = 至少三折、`seal≥1/3` = 有圈围住锚点），协议与物品规格是同一种公式（`Cradle` / `Sealable` 改为公式，拒收码次序不变），程序层 `if holds(v, f) then … else …`；金标 F 调参 16 条（含加一行 `KINDS.tide` → 1 圈 + 8 臂 → tide、重叠 `KINDS.spark` → `ambiguous`）+ H 逻辑 11 条；文档：`magic_theory_v1.md` v9.7（§7.7.7 + S50）、`SIGIL_CORE.md` v1.3（§4–§5）、`SIGIL_GRAMMAR.md` v1.3（§7 / §11）、`SIGIL_LANG.md` 头。
- **v9.8 删预设、参数 26 维、读法读全部测量（2026-12-17：`sigil_core.js` 85 条全绿）**：`index.html` 删 `PRESETS` / 预设按钮 / 预设面板组 / `applyPreset` / `markPreset` / `?p=`，启动直接进画墨迹模式（`?ink=` 四个笔迹示例保留）；九条墨迹改名 `fixtures` / `FIXTURES` 只留在 `tools/`；`readParams(M)` 把 `measureInk` 的全部读数摊成 26 维（拓扑 5 + 几何 6 `fill/bend/spin/stretch/spread/drift` + 谱 9 `h1..h8/cont` + 物质 3 `phase` + 材质 3 `heat/bond/seed`），`dials(prof, M)` 有测量 26 维、无测量 5 维；`KINDS` 七条（fire / clay / mist / wind / ice / stone / crystal）用几何 + 谱 + 相态写，盘 / 涡 / 焰 → clay / mist / fire；`make` 无测量 → `no measure`；`parseSigil` / lowering 事件带 `params`；金标 F 参数 22 + H 逻辑 12 = 85 条全绿；旧金标不变（`sigil_parse` 26/26、`sigil_probe` 17 条 0 不符、Core 89 条 / 785 ok）。文档：`magic_theory_v1.md` v9.8（§7.7.8 + S51）、`SIGIL_CORE.md` v1.4、`SIGIL_GRAMMAR.md` v1.4、`SIGIL_LANG.md` 头。
- **v9.9 没有物品表：法阵调的是地块的相态（2026-12-17：`sigil_core.js` 87 条全绿）**：v1.4 的 `KINDS` 七条仍是「环 → ice」的形状查表（违反 §22「元素不改变形态」）→ 全删；26 维读数分三组：拓扑 5 → 能力（协议）、相态 5（`heat/bond/crystal/plasma/fluid`）→ 物质、形态 16 → 场；`make` → `temper(v, pay)`：`state = plot.base + pay·(phase − base)`（`TERRAINS`：土 / 水 / 余烬）；元素 = 5 个连续数、无 `kind`；盘 / 焰 相态逐位相同 → 同物质不同形态；同一张环在土 / 水 / 余烬 → heat 0.337 / 0.377 / 0.557（环不代表任何东西）；法阵也能 temper；`if holds(v, heat ≥ 0.8)` 选 temper / manifest；金标 F 24 + H 12 = 87 条全绿；旧金标不变（`sigil_parse` 26/26、`sigil_probe` 17 条 0 不符、Core 89 条 / 785 ok）。文档：`magic_theory_v1.md` v9.9（§7.7.9 + S52）、`SIGIL_CORE.md` v1.5、`SIGIL_GRAMMAR.md` v1.5、`SIGIL_LANG.md` 头。
- **v10.0 逻辑也有拓扑：划 ¬ / 交 ∧ / 触 ∨，图式项本身是公式（2026-12-17：`sigil_core.js` 101 条全绿）**：逻辑三子进图式层 `S` —— `not(A)` 划（开放笔两端在圈外、笔身穿圈，`hit/pts ≥ 0.15`；读数 P+1）、`and(A,B)` 交（根圈互有 10%–90% 的点在对方内）、`or(A,B)` 触（互入 < 5% 且边界最近距离 < 0.06·rMean）；可画性：`not` 要 `outerRing(A)`、`and/or` 两边都要（`not needs a loop` / `and needs two loops` / `or needs two loops`）；`satTerm`：原子 = 图样本 `v ⊒ prof(P)`（五读数逐项 ≥），`not/and/or` 递归；`sat` / `guardFormula` 见 `isSigil` 就转 `satTerm` / `guardTerm`（拒收码 `not satisfied: <pretty>`），协议可以是图式项；`sigil_parse.js` **29/29**（+3 夹具：划 → `Not(Seal(Loop))`、交 → `And(Seal(Loop), Seal(Loop))`、触 → `Or(Seal(Loop), Loop)`）；`tools/sigil_core.js` **101 条全绿**（+I 组 14 条：原子 ≡ L 公式（29 夹具逐条）、¬ / ∧ / ∨、协议拒收码、`if holds(v, 图式项)`、不可画码、三条墨迹 → 项）；旧金标不变（`sigil_probe` 17 条 0 不符、Core 89 条 / 785 ok）；运行时 `index.html` 未接逻辑拓扑（诚实边界）。文档：`magic_theory_v1.md` v10.0（§7.7.10 + S53）、`SIGIL_CORE.md` v1.6、`SIGIL_GRAMMAR.md` v1.6、`SIGIL_LANG.md` 头。
- **v10.1 程序层补全控制流：`if` 已有 / `for` 有界 / 次数读自法阵（2026-12-17：`sigil_core.js` 114 条全绿）**：盘点三层语法 —— `if` 在 P（v1.3；条件 v1.6 起可写图式项）；缺的是**迭代 / 顺序 / 算术 / 读数→整数**。补 `for i in lo..hi do P`（界求值成数、整数化、≤64 步 `too many iterations`；体是事件 → `batch`，`run(批, W)` 按序交世界；否则最后一步的值；0 次 → null）、`seq(P,P)`（两事件按序成批；否则 b 的值）、算术 `+ − * /`（`not a number` / `division by zero`）、`count(x, dial)`（读数→整数：fold→A、rings→C、flow→P、depth→N、seal→S；`not a diagram` / `no such count: …`）。`for i in 1..count(v,'fold') do alter(v,0.2)`：三瓣 3 条 Alter、环 0 次（null）；`if holds(v, Seal(Loop)) then for … else manifest`：三瓣 3 条 Alter（age 4.8）/ 羽流 → 场。**分支与迭代是时间，不上墨迹**（§7.5）：墨迹上只有条件（划/交/触）与次数（`rep` 的 m）；仍不做递归 / `while` / pair / 比较。`tools/sigil_core.js` **114 条全绿**（+J 组 13 条）；旧金标不变（`sigil_parse` 29/29、`sigil_probe` 17 条 0 不符、Core 89 条 / 785 ok）；运行时未接控制流（诚实边界）。文档：`magic_theory_v1.md` v10.1（§7.7.11 + S54）、`SIGIL_CORE.md` v1.7、`SIGIL_GRAMMAR.md` v1.7、`SIGIL_LANG.md` 头。
- **v10.2 运行时接上 v1.6 / v1.7：逻辑拓扑 + 控制流进 `index.html`（2026-12-17：`rt_probe.js` 29/29）**：下一步第 1 条（逻辑拓扑进运行时）与第 2 条（控制流进运行时）一起做。`inkLogic(strokes, rMean)` 成为划 / 交 / 触的唯一实现（`sigil_parse.js` 直接调它 —— 同一把尺子）；`inkTerm` + `sigPretty` 由读数还原 pretty；`measureInk` 第 5c 步 → `M.logic = {not, and, or}`、末尾 `M.term`（与 parser tree 逐字相同）；`sigilCaps` 带 `not/and/or/term`；`lowerManifest` / `lowerSigil` 事件带 `logic` + `term`。程序层 `SP/SQ/SL/SG` + `sgSat/sgSatTerm/sgGuard/sgGuardTerm/sgDials/sgHolds/sgEvalTerm/sgSigil/sgCall/sgEv/sgRun`（与 `sigil_core.js` 同语义：`for` ≤64、`seq`、算术、`count`、`if holds`、图式项当公式）；`sgCall` 五个动词 → `lowerManifest` / `lowerSigil` → `worldReceiveEvent`。`tools/rt_probe.js` **29/29**（新探针：从 `index.html` 抠函数在 Node 里跑）；`sigil_parse` 29/29（+3 断言：`M.term == tree`、`M.logic` 个数 == `Not/And/Or` 个数、`caps.logic == M.logic`）；旧金标不变（`sigil_core` 114 条、`sigil_probe` 17 条 0 不符、`world_probe` / `flower_probe` 正常）；`index.html` 内联脚本 `node --check` 通过。诚实边界：运行时世界没有 `Ward` / `Temper`（`no such spell: ward`）；无 `M` 的图式项 `generate` → `no measure`；`alter/destroy` 的 payload 省略 = 1.0。文档：`magic_theory_v1.md` v10.2（§7.7.12 + S55）、`SIGIL_CORE.md` v1.8（§1.11 / §8.17 / §9 K）、`SIGIL_GRAMMAR.md` v1.8（§10）、`SIGIL_LANG.md` 头。
- **v10.3 手绘这一侧：阈值稳定性、`Join` 接、触的 10%、`rep` 真 n 重积（2026-12-17：`sigil_parse` 36/36、`sigil_core` 119 条、`robust_probe` 通过）**：新探针 `tools/robust_probe.js`（16 夹具 × 7 变换 × 6 种子）：抖动 ≤ 0.02 时划 / 交 / 触 / 接的逻辑判定与个数 **0 翻**（0.03 接 3/168 翻）、12 条无逻辑夹具误触发 **0**、C/P/N/S 672 次 **0 翻**；`join(A,B)`：两条开放笔端点相接（端点距 < 0.05·rMean、**接点度 = 2**、向外切线反向 `dot < −0.5`），`outerPort` / `join needs two ports`，读数与 ⊗ 同（C/P/S 相加，N/A max），当公式 = `∧`（`Join(Port, Port)` 对 盘 / 羽流 真、对 环 假）；触的互入阈值 5%→10%（手绘相切抖动 0.02 时重叠到 5.9%）；`fold(m)` = m 瓣星（m=3..8）→ A=m、C=1、S=1 → `Rep(m, Seal(Loop))`；`sigil_core.js` I 组 +5 条 = **119 条**（`satTerm` / `guardTerm` 加 `join` 分支 = 与 `and` 同义）；`sigil_parse.js` **36/36**（+ 接夹具、fold(3..8)、`noFold` 树改为 `Join(Port, Port)`）；羽流 5 笔根部 0.0057 被「度 = 2」挡住仍是 `Rep(4, Port×5)`；诚实边界：A（瓣数，底噪 0.04）在直线类墨迹上抖动 0.012 会 0↔5 翻（64/672）、`bend` 不稳（`curv` 累加 |切线转角|，jit 0.004 max|Δ| 0.71，修法未做）、`cont` 稳（≤0.02）、`join` 只认端点对端点（T 形不算）。文档：`magic_theory_v1.md` v10.3（§7.7.13 + S56）、`SIGIL_CORE.md` v1.9（§2 / §8.5·16 / §9 I）、`SIGIL_GRAMMAR.md` v1.9（§1–§5 / §8.3）、`SIGIL_LANG.md` 头。
- **v10.4 运行时世界补 `Ward` / `Temper`（2026-12-17：`rt_probe.js` 42/42）**：`index.html` 加 `PHASE_KEYS` / `TERRAINS`（earth/water/ember）/ `phaseOf` / `temperState`（与 `sigil_core.js` 同一组数）；`world.plot.warded / terrain / base`、`world.element = {heat,bond,crystal,plasma,fluid,fuel,age,seed}`（无 `kind`）；`lowerSigil` 加 `Ward`（Sealable，无封 → `kind Ward`）与 `Temper`（无协议、荷原样带出、无 M → `no measure`）；`worldReceiveEvent` 加两个分支（Ward：`kind Ward` → `burned` → `warded`；Temper：`burned` → `no measure` → `no payload` → `occupied` → `element`）；`sgCall` 七个动词。实测：焰 0.6382/0.35/0.68/0.28、盘 = 焰 逐位同、环 0.3373/0.59/0.88、土/水/余烬 heat 0.3373/0.3773/0.5573、法阵 0.1992/0.812；`seq(ward, temper)` 批 2 条；`if holds(v, heat ≥ 0.8)` 焰 → Temper 事件 / 环 → 场。诚实边界：运行时所有事件（含 ward）都要 M（`ward(项)` → `no measure`；核心的 ward 允许无 M）；`world_probe.js` 的 `grabConst` 改成按 depth 0 的 `;` 截断（原来找 `{`，遇到 `PHASE_KEYS` 数组会吞掉后面的 `TERRAINS`）。文档：`magic_theory_v1.md` v10.4（§7.7.14 + S57）、`SIGIL_CORE.md` v1.10、`SIGIL_GRAMMAR.md` v1.10、`SIGIL_LANG.md` 头。
- **v10.5 参数进 Core + 多库 / 命名空间（2026-12-17：`sigil_core.js` 134 条、`rt_probe.js` 48/48、Core 整包 809 ok）**：「都做完」第 5 / 7 条。Core 新 `SigilParams.cs`（`SigilParams.From(in SpellMeasure, seed)` 26 维，索引序 = JS `readParams` 键序；`ElementState` / `Terrain` / `Terrains.Base` / `Temper`）；`SpellMeasure.OpenFraction`（= `InkFieldResult.Leak`）；`WorldRequest.Ward = 6, Temper = 7`、`Plot.Warded / Terrain / Base / SetTerrain`、`WorldElement`、`SigilLower.Allows`（Ward 要 `CanSeal`、Temper 恒放行）、`SpellWorld.ReceiveWard / ReceiveTemper`；JS `SPELL_LIB` / `spellName` / `callable`、`LIB.field / plant / element / ward`（`LIB.ward.ward = LIB.ward`，扁平别名保留）、运行时 `SG_LIB`；库名不符 → `no such spell: <原名>`。金标：`sigil_core` +L 组 8、`rt_probe` +D 组 6、Core `GoldenWorldTest` +G14 16 条。
- **v10.7 `bend` 的 `curv` 改有符号总转角（2026-12-17：`sigil_core.js` 134 条、`rt_probe.js` 48/48、`sigil_parse.js` 36/36）**：`index.html` `measureInk` 第 7 步从 Σ|切线转角|/弧长 改为 `curv = |Σd| / 弧长`（开放笔 Σd 望远镜求和；闭合笔总转角 = 绕数·2π，与 `inkLogic` 同一闭合判据）；纯抖动 jit 0.004 `bend` max|Δ| 0.71 → 0.037（jit 0.012 0.115）；八条同向弯夹具读数几乎不变，三瓣 / 羽流抵消；`robust_probe.js` D 段新断言「jit 0.012 bend 纯抖动 ≤ 0.15」；文档 `magic_theory_v1.md` v10.7（§7.7.16 + S60）、`SIGIL_CORE.md` v1.13、`SIGIL_GRAMMAR.md` v1.13、`SIGIL_LANG.md` 头。
- **v10.6 命名层（2026-12-17：仅展示）**：Core 新 `SigilNaming.cs`（`Region` / `ToB5` / `Epsilon` = `Terrains.Base(t).Heat − 0.5` / `Weights` / `Name`），`StandardCatalog.Naming()` 成为唯一通道表（`Create()` 复制 `Centroids`）；JS `B5_CHANNELS` / `B5_SIGMA` / `toB5` / `nameWeights` / `nameOf` / `terrainEps`（`sigil_core.js` 与 `index.html` 同一组数）；世界 / 元素不存名字，名字由状态现算；金标 `sigil_core` K 组 7 条、Core G15 `NamingIsASoftWeight` 8 条。文档：`magic_theory_v1.md` v10.5 / v10.6（§7.7.15 + S58 / S59 + 附录 B + 版本表）、`SIGIL_CORE.md` v1.12、`SIGIL_GRAMMAR.md` v1.12、`SIGIL_LANG.md` 头。
- **v10.8 调质物进 3D（2026-12-17：`rt_probe.js` 57/57）**：`temper` 的 5 个相态数（晶 / 浆 / 流）变成世界坐标里一个 SDF 物体（`elemSDF` / `elemShade`）—— 晶 = 硬面八面体（绕 y 按 seed 转、竖轴 0.82 拉长）、浆 = 球（自发光 + 竖向丝、不吃明暗）、流 = 摊开的扁椭球（下被地面切平、带涟漪），三者按权重线性混合（权重和 = 1 ⇒ 连续）；热只改色温、键 = 凝聚、荷 = 大小与亮度、`age` = 生长包络 `1−e^{−age·3.0}`；11 个 `uElem*`、`P.elem*`、`stepElement` / `writeElementUniforms`、`WRULES.ElemSizeMin 0.16 / ElemSizeMax 0.30 / ElemGrowRate 3.0 / ElemOffset 0.42`；落点 `plot.x+0.42 / −1.06 / plot.z`；面板「世界 · 调质」组（地形 / 荷 / 施放）+ HUD 行 + `?terrain=` / `?pay=` / `?cast=flower,temper` / `?elem=0`（`?cast=` / `?seal=` 移到点火后 `applyUrlWorld()`，修掉 `?ink=…&cast=flower` 拿不到测量）；金标 `?elem=0` 对 P21（`_old_elem.html`）**0/522000、max=0、sha1 `f6a19d2e…` 相同**；`rt_probe.js` **57/57**（+ E 组 9）、`sigil_core` 134、`sigil_parse` 36/36、`sigil_probe` 0/17、`robust_probe` 通过。截图：`p22_elem_earth.png`（土·法阵 → 青白八面体）、`p22_elem_plasma.png`（涡·浆 → 品红发光球）、`p22_elem_fluid.png`（水·低荷 → 琥珀液滴）、`p22_elem_both.png`（花 + 调质物同在世界）。文档：`magic_theory_v1.md` v10.8（§7.7.17 + S61）、`SIGIL_CORE.md` v1.14、`WORLD.md` v0.8（§12 + G14）、`SIGIL_LANG.md` 头、`SIGIL_GRAMMAR.md` 头 / §10。
- **v10.9 火焰例子（2026-12-17：`rt_probe.js` 59/59）**：用「焰」墨迹（`?ink=flame` = `emberPts`，开放笔、流相 1.00）+ 余烬基底 + `temper(焰, 0.6)` 把整条链走通 → 5 数 热 0.858 / 键 0.17 / 晶 0.02 / 浆 0.24 / 流 0.74（展示名 `fire`）；**热进形态**：`hot = smoothstep(0.45, 0.85, heat)`，流相 `mix(冷摊扁椭球, 泪滴火舌, hot)`（下部圆贴地 + 上部细尖平滑并集、越高越晃、表面向上舔动 `lick` 两层），`elemShade` 热流自发光（根白热 → 尖橙红、外焰偏红、向上滚动闪烁）；土 / 水 / 余烬同一张焰热 0.638 / 0.678 / 0.858 连续（不是三种预设）；面板墨迹 demo 第 6 键「焰」；`?elem=0` 金标逐位回 P21（`body.noelem #inkDemos` 回 4 列 4 键，0/522000、max=0、sha1 `1db964f3…` 相同）；`rt_probe.js` 59/59（+2：火焰例子 5 数、`INK_DEMOS.flame` = `emberPts`）、`sigil_core` 134、`sigil_parse` 36/36、`sigil_probe` 0/17、`robust_probe` 通过；截图 `p23_fire_ember.png` / `p23_fire_ember_p1.png` / `p23_fire_water.png`。文档：`magic_theory_v1.md` v10.9（§7.7.18 + S62）、`SIGIL_CORE.md` v1.15、`WORLD.md` v0.9（§12 + G14）、`SIGIL_LANG.md` 头、`SIGIL_GRAMMAR.md` 头 / §10。
- **v10.10 逻辑翻正：世界设数，法阵反映（v1.16；`rt_probe.js` 61/61、`sigil_core.js` 132 条、Core 116 条 / 812 ok）**：用户纠偏「我们是给世界设定数值，通过法阵反映，现在的数值全是给法阵本身设定的」→ 相态 5 数（热 / 键 / 晶 / 浆 / 流）归世界（`world.plot.base`：`TERRAINS` 基底 + `setPlotState` / `?state=热,键,晶,浆,流` + 面板 5 滑杆 `#wsHeat…`），法阵只反映它（`phaseOf(world.plot.base)` → `sgDials` 的相态 5 键）；墨迹读数 26 → 21（拓扑 5 + 形态 16；`readParams` 删相态，`M` 删 `stress / struct / charge / burst / loop / dilute / bond / phase / heat / sigma / life`；旧夹具相态读数删）；`temperState(base, pay) = base × clamp(pay)`（荷 = 耦合强度；旧 `base + pay·(phase − base)` 删）；场（`applyWorldToField`：`P.heat / P.phase / spell.bond·sigma·life·pulseAmp`）、花谱（`flowerTraits(M, st)` / `sigilCaps` / `generateCharter`）、公式 `heat ≥ 0.8` 全读世界；Core `SigilParams` 21 维（无相态字段）、`Temper(base, pay) = base × Sat(pay)`、`Plot.SetBase`、`FlowerTraits.From(m, seed, world)`（`Sigma = BaseSigma` 0.30）；火焰例子改 `?ink=flame&state=0.86,0.17,0.02,0.24,0.74&cast=temper&pay=1&wage=6`（同一张焰 @ 土 × 0.6 → 热 .15 冰球、@ 余烬 × 0.6 → 热 .48 品红发光球；截图 `p24_fire_state/earth/ember.png`、`p24_world_ui.png`）；金标：`?elem=0` 不再逐位回 v1.15（按设计，52.82% 像素变），新内部金标 `?elem=0` ≡ `?state=土 5 数` ≡ `?terrain=earth`（0/348000、max 0）。文档：`SIGIL_CORE.md` v1.16、`WORLD.md` v0.10（§4.6 + G14/G15）、`magic_theory_v1.md` v10.10（§7.7.19 + S63）、`SIGIL_GRAMMAR.md` v1.16、`SIGIL_LANG.md` 头。
- **v10.11 世界 9 数（v1.17；`sigil_core.js` 135 条、`rt_probe.js` 62/62、Core 117 条 / 813 ok）**：用户「重设数，让它能完整描述」→ 世界从相态 5 数扩成 **9 数**（相态 5 + `mass` 量 + `grain` 形 / 颗粒 + `purity` 质 / 纯度 + `age` 时 0..1 成熟度；各自 0..1 不强制 Σ=1，诚实边界）；`WORLD_KEYS` 9 键、`TERRAINS` 每行 9 数、`temperState(base, pay) = base × clamp(pay)` 对 9 数统一成立（`fuel` 并入 `mass`，`age` 从秒改 0..1、`ElemAgeRate 1.0` 到 1 停；`seed` 是骰子不算数）；`matterOf(world.plot.base)` → `dials` **30 键**（21 读数 + 9 世界；无世界 21 维、无测量 5 维不变），公式可写 `mass ≥ 0.5` / `age ≥ 0.5`；调质物 3D：`uElemFuel` → `uElemMass`（大小 `ElemSizeMin .16 / Max .30` + 亮度）、`uElemGrain`（SDF 颗粒 `0.075·gr·gn`）、`uElemPurity`（退饱和 `mix(tl, tint, 0.35+0.65·pu)`，pu=1 逐位不变）、`age` 0..1 生长包络；花谱 `Size = (0.30+0.20·Bond)·(0.6+0.4·Mass)`、色饱和 `0.35+0.65·Purity`；面板 9 滑杆（`#wsHeat…wsAge`）、`?state=` 5..9 数、HUD「量 x 粒 x 纯 x · 时 x」；火焰例子 `?ink=flame&state=0.86,0.17,0.02,0.24,0.74,1,0.15,0.85,0&cast=temper&pay=1&wage=6`（截图 `p25_fire_state.png`、`p25_world_ui.png`）；金标 `?elem=0` ≡ `?state=土 5 数` ≡ `?terrain=earth`（0/348000、max 0）；Core `ElementState` 9 字段 / `Terrains.Base` 9 数 / `WorldElement { State, Seed }` / `FlowerTraits` × 量 / `GoldenWorldTest` 117 条；文档：`SIGIL_CORE.md` v1.17、`WORLD.md` v0.11（§4.6 + G14/G15 + W9）、`magic_theory_v1.md` v10.11（§7.7.20 + S64）、`SIGIL_GRAMMAR.md` v1.17、`SIGIL_LANG.md` 头。
- **v10.12 墨迹推出相态 5 数（v1.18；`sigil_core.js` 135 条、`rt_probe.js` 62/62、Core 117 条 / 813 ok）**：用户「法阵不是调参吗，要调出对应世界的参数才代表实际不是吗」→ 选定「墨迹自己推出 9 数」—— 世界各物质都有九数代表，法阵调到对应数时就代表对应物质；量 / 粒 / 纯 / 时「之后会再增加逻辑语法的法阵模块，会由这些推出」。v1.18 先落**相态 5 数回墨迹**：`measureInk` 恢复 v1.15 的三组几何推导（`stress / struct / charge / burst / loop / dilute` → `heat`；`loopI / openI / wCry / wPla / wFlu` → `phase`（Σ = 1）；`bond`），`readParams(M)` **21 → 26 维**（拓扑 5 + 形态 16 + 相态 5）；**法阵调到对应数就代表对应物质**（环 / 法阵 → 晶 1，盘 / 焰 → 流 1，涡 → 浆 1，羽流 → 浆 .4991 / 流 .5009；热：盘 / 焰 .897、三瓣 .6146、环 .3964、法阵 .1661）；`dials` 仍 **30 键 = 26 墨迹 + 4 世界**（`sgDials` / `dials(prof, M, st)` 先 `matterOf(world.plot.base)`、后 `readParams(M)`：相态 5 键由墨迹覆盖世界，量 / 粒 / 纯 / 时 4 键仍来自世界；无测量只有拓扑 5 维、无世界 26 维）；公式 `heat ≥ 0.8` 改读墨迹热（焰 / 盘 真、法阵 / 环 假）；**场 / 花谱 / `temper` / 面板 9 滑杆 / `?state=` 仍读世界 9 数**（`world.plot.base` 仍是 9 数）；Core `SigilParams.Dim = 26`（`Heat / Bond / Crystal / Plasma / Fluid`，索引 21..25；同角色不同算术：`closed` 用 `ClosedLoops > 0` vs `gapMin / aim`，`specPeak` 用 `peak`）；文档：`SIGIL_CORE.md` v1.18（§4.1 + §8.23 诚实边界）、`WORLD.md` v0.12（§4.6 + W10）、`magic_theory_v1.md` v10.12（§7.7.21 + S65）、`SIGIL_GRAMMAR.md` v1.18（§7.1 + §11）、`SIGIL_LANG.md` 头。
- **v10.13 以火焰五数为主要：删五条硬互斥机制 + Core 相态孪生（v1.19；`sigil_core.js` 135 条、`rt_probe.js` 62/62、`sigil_parse` 36/36、`sigil_probe` 0/17、Core 117 条 / 813 ok）**：审计出与火焰五数（热 .897 / 键 .15 / 晶 0 / 浆 0 / 流 1）硬互斥的五条机制（`GENERATE_MIN` 生成门槛、`petals ≥ 3` 门槛、`bond` 加法式、`dilute` 摊薄、`loopI` 全局 `gapMin`/`aim`）与 Core `SigilParams.From` 的相态孪生（同角色不同算术）；全部删掉 —— `sigilCaps.ok = !!M`、`generateCharter` 不拒收（`missing` 恒空，`seal = S ≥ 1` 仍管 Alter / Move / Destroy / Ward）；`heat = clamp(burst + loop)`；`bond = 0.15` 恒；`loopI = 闭合笔数 / 总笔数`；Core `From` 删 v1.18 相态推导（`Dim = 26` 保留、5 维恒 0）；`sigil_parse` 拒收码删、`sigil_probe` 改「无门槛 17/17 可生成」；`flower_probe` / `world_probe` 去 `GENERATE_MIN`。新实测：法阵 热 .5315 键 .15 晶 1；环 热 .3964 键 .15 晶 1；三瓣 热 .6146 键 .15 晶 1；羽流 热 .4777 键 .15 浆 .499 流 .501；盘 / 焰 热 .897 键 .15 流 1（不变）；涡 浆 1；2 圈 + 3 臂 晶 .268 浆 .732；划 晶 .304 浆 .553 流 .143；单笔开口密螺旋 ≥ 8 圈（r = R·u^2.2）五数 = 火焰五数且可生成。文档：`SIGIL_CORE.md` v1.19（§8.24）、`WORLD.md` v0.13（§4.4 / §4.6）、`magic_theory_v1.md` v10.13（§7.7.22 + S66，顺手修掉 §7.7.21 前多出的一个 `## 8` 标题）、`SIGIL_GRAMMAR.md` v1.19、`SIGIL_LANG.md` 头。
- **形态从谱来**（`tools/flower_probe.js`）：瓣数 = 角向谱 `AH[3..8]` 去底噪（8 阶中位数）后最大阶、
  `≥ 0.04` 才算「折」；实测三瓣 3（0.368）/ 椭圆 4（0.072）/ 羽流 4（0.179）/ 法阵 8（0.259）。
  `Cap=1+3·Bond`、`Size=0.30..0.50`（Bond 线性）、色相 = 相态锚（`texW` 门控）、`seed` = P20 种子。
- **时间来自世界**（`tools/world_probe.js`）：`WRULES` + `stepPlant/tickWorld`，`tickWorld(dt)` 只有一个 `dt`。
  湿地显式生成：只有法阵被接收 → `2.00 sprout / 4.37 bloom / 19.37 wilt(season)`、`Hmax 0.484`
  （其余八个拒收，面板 `#genState` 显示缺项）；干地（`?dry=1`）：法阵 `5.00 wilt(thirst)`；
  同地第二发拒收（地块已被占用）；同笔重画 `seed 0.715291` 两次逐位同、8 瓣。
- **渲染**：SDF 植物按世界坐标 `uPlantPos`（G6），球面追踪 + 四面体差分法线；`uPlantLight` 只吃
  `spellFade/spellEmber`（源断后底亮度仍在：G1 画面半）。`?flower=0` ⇒ `uPlantW=0`、HUD 世界行不输出，
  且 `#genGroup` 整组隐藏（`body.noflower`）。
- **金标**：`?flower=0` 对 P20（`_p20.html`）三瓣、环各 **0/522000、max=0，sha1 相同**（P21.2 改后复测仍同）。
- 画廊图 `p21_flower.png`（P21.2 重拍：行 1 法阵 1.0/2.8/4.6/10/21 s；行 2 普通法术 + `cast=flower` 被拒收；
  行 3 面板「世界 · 生成花」组：可提交 / 已生成 / 世界拒收）。
- 已知：`uPlantLight` 是亮度代理不是光谱；`?world=0` 仍守 P13 逐位不变。
