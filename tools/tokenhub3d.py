# -*- coding: utf-8 -*-
"""Generate PvZ models through Tencent TokenHub 3D API (hy-3d-3.1).

Token: env TOKENHUB_API_KEY, or tools/tokenhub-key.txt

Usage:
  python tools/tokenhub3d.py --dry-run
  python tools/tokenhub3d.py --keys sunflower,wallnut
  python tools/tokenhub3d.py
"""
import argparse
import json
import os
import sys
import time
import urllib.request

for _s in (sys.stdout, sys.stderr):
    if hasattr(_s, "reconfigure"):
        try:
            _s.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "tools", "model-prompts.json")
PREVIEW_DIR = os.path.join(ROOT, "tools", "previews")
BASE = "https://tokenhub.tencentmaas.com/v1/api/3d"
MODEL = "hy-3d-3.1"


def token():
    t = os.environ.get("TOKENHUB_API_KEY", "").strip()
    if t:
        return t
    path = os.path.join(ROOT, "tools", "tokenhub-key.txt")
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return f.read().strip()
    return ""


def post(path, payload, key, timeout=90):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        BASE + path, data=body, method="POST",
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError("HTTP %s: %s" % (e.code, e.read().decode("utf-8", "replace")[:400]))


def fetch(url, out_path, timeout=600):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp, open(out_path, "wb") as f:
        while True:
            chunk = resp.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--keys", default="")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--timeout", type=int, default=1800)
    args = ap.parse_args()

    with open(MANIFEST, "r", encoding="utf-8") as f:
        man = json.load(f)

    wanted = [k.strip() for k in args.keys.split(",") if k.strip()]
    models = [m for m in man["models"] if not wanted or m["key"] in wanted]

    todo = []
    for m in models:
        out = os.path.join(ROOT, m["file"])
        exists = os.path.exists(out)
        print("  %-11s %-8s %s" % (m["key"], m["title"], "已存在" if exists else "待生成"))
        if not exists or args.force:
            todo.append(m)

    if args.dry_run:
        print("\n(dry-run)")
        return 0
    if not todo:
        print("\n没有需要生成的任务")
        return 0

    key = token()
    if not key:
        print("\n缺少 TOKENHUB_API_KEY（或 tools/tokenhub-key.txt）")
        return 2

    failed = []
    for m in todo:
        prompt = m.get("prompt_zh") or m["prompt"]
        print("\n[提交] %s —— %s" % (m["key"], m["title"]), flush=True)
        try:
            sub = post("/submit", {"model": MODEL, "prompt": prompt}, key)
        except Exception as e:
            print("  [失败] %s" % e); failed.append(m["key"]); continue

        job_id = str(sub.get("id") or sub.get("job_id") or "")
        if not job_id:
            print("  [失败] 没有拿到任务 id: %s" % sub); failed.append(m["key"]); continue
        print("  job = %s" % job_id, flush=True)

        started = time.time()
        data = None
        while True:
            time.sleep(10)
            try:
                q = post("/query", {"model": MODEL, "id": job_id}, key)
            except Exception as e:
                print("  poll error: %s" % e); continue
            status = q.get("status")
            if status in ("completed", "succeeded", "success", "done"):
                data = q.get("data") or []
                break
            if status in ("failed", "error", "cancelled", "canceled"):
                print("  [失败] 任务状态 %s: %s" % (status, q)); failed.append(m["key"]); data = None; break
            if time.time() - started > args.timeout:
                print("  [超时] job 仍在跑: %s" % job_id); failed.append(m["key"]); data = None; break

        if not data:
            continue

        glb = next((d for d in data if str(d.get("type", "")).lower() == "glb"), None)
        if not glb:
            print("  [失败] 返回里没有 glb: %s" % data); failed.append(m["key"]); continue

        out = os.path.join(ROOT, m["file"])
        os.makedirs(os.path.dirname(out), exist_ok=True)
        print("  [下载] %s" % os.path.basename(out), flush=True)
        fetch(glb["url"], out)

        png = glb.get("preview_image_url")
        if png:
            os.makedirs(PREVIEW_DIR, exist_ok=True)
            try:
                fetch(png, os.path.join(PREVIEW_DIR, "%s.png" % m["key"]), timeout=180)
            except Exception as e:
                print("  (preview failed: %s)" % e)

        print("  [完成] %s  %.1f MB  %.0fs" % (m["file"], os.path.getsize(out) / 1e6, time.time() - started), flush=True)

    print("")
    if failed:
        print("失败: %s" % ", ".join(failed))
        return 1
    print("全部完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
