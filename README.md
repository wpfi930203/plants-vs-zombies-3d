# 植物大战僵尸 3D

用 Three.js 复刻的经典塔防，角色模型由 AI 生成（腾讯混元 3D，GLB）。**现在就能玩**，模型缺失时自动用程序化占位模型顶上。

![游戏画面](preview.png)

> 仓库：<https://github.com/wpfi930203/plants-vs-zombies-3d>

## 当前状态

- ✅ **6 个关卡全部可通关**（每关 5 波），5 套新机制 + 10 个新角色，见下
- ✅ 自动化回归：`node tools/test-levels.mjs`（用 playwright-core 驱动本机 Chrome，逐关快进到结局读状态）
- ✅ 分支验证：空场地会按预期失败（`state=lost`）、潮汐涨潮生效（`flooded=true`）

### 关卡

| # | 关卡 | 机制 | 新角色 |
| --- | --- | --- | --- |
| 1 | 1-1 阶梯庭院 | 基础玩法（5 波） | — |
| 2 | 1-2 斜坡保龄球 | 左侧两列 30° 斜板（僵尸上坡减速 20%），滚石坚果周期性滚落、越过障碍后跳到相邻行；滑板僵尸 25% 闪避 | 弹簧滚石坚果 / 滑板冲锋僵尸 |
| 3 | 1-3 迷雾矮墙阵 | 矮墙挡平射、玉米投手抛物线越墙定身、梯子僵尸架梯 | 潜望镜玉米投手 / 梯子盾牌僵尸 |
| 4 | 2-1 深渊透明泳池 | 水面/池底双层、睡莲、Tab 切水下视角 | 深海灯笼鱼草 / 潜水艇僵尸 |
| 5 | 2-2 潮汐水闸 | 30 秒涨退潮，普通植物被淹停火掉血 | 红树林哨兵 / 冲浪海豚骑士 |
| 6 | 3-1 螺旋钟楼 | 三层平台，僵尸爬坡换层 | 旋转向日葵雷达 / 飞爪攀岩僵尸 |

### 调试模式

- 关卡选择页底部有 **「🔓 测试模式：解锁全部关卡」** 按钮，点一下全部解锁并记录到 localStorage
- `?unlock=1` / `?debug=1`：URL 上直接带上也能全解锁
- 开发服务器已改成 `tools/serve.py`（`Cache-Control: no-store`），改完代码**普通刷新**即可，不用 Ctrl+F5
- `?level=N&autostart=1&demo=1&t=秒数`：直接进第 N 关、自动铺满阵容、快进到指定秒数
- `?debug=1` 会在顶部显示 `t / wave / zombies / sun / state`，并把 `window.__game` 暴露给控制台
- `node tools/test-levels.mjs 1=320 2=340 ...`：用 playwright-core 驱动本机 Chrome 批量跑，输出每关结局

### 通关测试记录

```
L1: PASS  t=161.7s  wave=5/5  state=won
L2: PASS  t=157.8s  wave=5/5  state=won
L3: PASS  t=305.3s  wave=5/5  state=won
L4: PASS  t=147.8s  wave=5/5  state=won
L5: PASS  t=155.7s  wave=5/5  state=won
L6: PASS  t=155.3s  wave=5/5  state=won
```
- ✅ **混元模型已全部接入 6 个**：豌豆射手、向日葵、坚果墙、樱桃炸弹、土豆地雷、僵尸
  （寒冰射手 / 双发射手复用豌豆射手染色，锥桶 / 铁桶僵尸复用普通僵尸戴帽子）
- 📦 模型体积：原始 6 个共 170 MB → 压缩后 **3.1 MB**（`tools/optimize-models.ps1`）

## 运行

```powershell
cd "D:\LIUSHI\植物大战僵尸"
.\start.ps1          # 起本地服务并自动开浏览器
```

或者手动：

```powershell
& "C:\Users\fiona\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe" -m http.server 8123 --bind 127.0.0.1
```

浏览器打开 <http://127.0.0.1:8123/>

调试参数：
- `?autostart=1` 跳过开始界面
- `?demo=1` 小阵容（9 株）／`?demo=2` 满阵容（30 株）／`?demo=3` 樱桃炸弹+土豆地雷／`?demo=4` 割草机
- `&t=22` 快进 22 秒（配合 demo 直接看某个时间点）
- `?debug=1` 顶部显示时间/波次/僵尸数/阳光
- `?selftest=1` 自动点击 (2,2) 格子验证种植链路

## 玩法

| 操作 | 说明 |
| --- | --- |
| 点种子卡 → 点草坪 | 种植（卡片有冷却与阳光限制） |
| 点阳光 | 收集 +25 |
| 数字键 1-7 | 快速选植物 |
| S / 铲子按钮 | 铲除植物 |
| Esc | 取消选择 |

10 波僵尸，5 条草坪 × 9 列，每条草坪一台割草机（一次性）。最后一波清空即胜利；僵尸走到房子即失败。

## 目录结构

```
index.html          入口，importmap 指向本地 three.js
styles.css          HUD/卡片/开始结束界面
vendor/             three.module.js、GLTFLoader、SkeletonUtils（本地化，无需联网）
src/config.js       全部数值：植物、僵尸、波次、格子坐标
src/scene.js        草坪、房子、栅栏、灯光、相机自动取景、拾取
src/models.js       程序化占位模型 + GLB 归一化（缩放/居中/落地）
src/assets.js       GLB 加载，缺失自动回退占位模型
src/game.js         核心逻辑：种植、子弹、僵尸、波次、阳光、割草机、胜负
src/ui.js           阳光/种子卡/进度条/横幅
src/audio.js        WebAudio 合成音效（无音频文件）
src/main.js         装配与游戏循环
assets/models/      Meshy 模型放这里，文件名见 src/assets.js 的 MODEL_FILES
```

## 接入 Meshy 模型

1. 生成 GLB，按 `src/assets.js` 里 `MODEL_FILES` 的文件名放到 `assets/models/`
   （`peashooter.glb`、`sunflower.glb`、`wallnut.glb`、`potatomine.glb`、`cherrybomb.glb`、
   `snowpea.glb`、`repeater.glb`、`zombie.glb`、`conehead.glb`、`buckethead.glb`）
2. 刷新页面即自动替换，其余缺失的仍用占位模型
3. 朝向不对就改 `MODEL_FILES[key].face`（角度，绕 Y 轴），大小不对改 `height`

**省模型的复用规则**（已实现，不用额外生成）：

- `snowpea` 没有独立模型时复用 `peashooter` 并染成冰蓝，`repeater` 复用并染深绿
- `conehead` / `buckethead` 没有独立模型时复用 `zombie`，由引擎在头顶戴锥桶/铁桶

## 生成 Meshy 模型（当前被套餐挡住）

- `tools/model-prompts.json`：6 个模型的 prompt、面数、目标路径
- `tools/generate-models.ps1`：一条命令跑完「预览 → 2K 精修 → 下载到 assets/models/」

```powershell
cd "D:\LIUSHI\植物大战僵尸"
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\generate-models.ps1
# 只做指定模型：
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\generate-models.ps1 -Keys peashooter,sunflower
```

价格：Smart Topology 预览 5 积分 + 2K 精修 10 积分 = **15 积分/个**，6 个共 90 积分。

**当前卡点**：账号是**免费套餐**，API 直接返回

```
error: meshy api 402 on /text-to-3d:
Task creation on the free plan is no longer supported.
```

免费套餐的月度积分不能用来创建任务。升级 <https://meshy.cn/settings/subscription> 后重跑脚本即可；
脚本已验证能正确报出这个错误、不会重复扣费，已完成的模型会自动跳过。

## 数值（src/config.js）

- 阳光：开局 50，天降阳光每 8.5s 一颗 25，向日葵 7.5s 产 25
- 豌豆：20 伤害 / 1.4s；僵尸：普通 270 血、路障 640、铁桶 1370；啃食 55 dps
- 割草机：13 米/秒横扫整行，一次性
