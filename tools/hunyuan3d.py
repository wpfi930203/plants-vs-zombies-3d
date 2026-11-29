#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Generate the PvZ character models with Tencent Hunyuan 3D (ai3d API).

Docs:
  Submit: https://cloud.tencent.cn/document/api/1804/123447  (SubmitHunyuanTo3DProJob)
  Query : https://cloud.tencent.cn/document/api/1804/123448  (QueryHunyuanTo3DProJob)

Credentials, in this order:
  1. env  TENCENTCLOUD_SECRET_ID / TENCENTCLOUD_SECRET_KEY
  2. tools/tencent-key.json  {"secret_id": "...", "secret_key": "..."}

Usage:
  python tools/hunyuan3d.py --dry-run
  python tools/hunyuan3d.py --keys peashooter
  python tools/hunyuan3d.py
"""
import argparse
import hashlib
import hmac
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timezone

# 中文输出在 GBK 控制台上会乱码，统一成 UTF-8
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

HOST = "ai3d.tencentcloudapi.com"
SERVICE = "ai3d"
VERSION = "2025-05-13"
DEFAULT_REGION = "ap-guangzhou"
CT = "application/json; charset=utf-8"

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "tools", "model-prompts.json")
PREVIEW_DIR = os.path.join(ROOT, "tools", "previews")


def _hmac(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _load_credentials():
    sid = os.environ.get("TENCENTCLOUD_SECRET_ID", "").strip()
    skey = os.environ.get("TENCENTCLOUD_SECRET_KEY", "").strip()
    if sid and skey:
        return sid, skey
    path = os.path.join(ROOT, "tools", "tencent-key.json")
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            cfg = json.load(f)
        sid = str(cfg.get("secret_id", "")).strip()
        skey = str(cfg.get("secret_key", "")).strip()
        if sid and skey:
            return sid, skey
    return None, None


def call(action: str, payload: dict, secret_id: str, secret_key: str, region: str):
    """Signed POST with the TC3-HMAC-SHA256 scheme."""
    ts = int(time.time())
    date = datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d")
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    hashed_payload = hashlib.sha256(body.encode("utf-8")).hexdigest()

    canonical_headers = "content-type:%s\nhost:%s\n" % (CT, HOST)
    signed_headers = "content-type;host"
    canonical_request = "\n".join([
        "POST", "/", "", canonical_headers, signed_headers, hashed_payload,
    ])

    credential_scope = "%s/%s/tc3_request" % (date, SERVICE)
    string_to_sign = "\n".join([
        "TC3-HMAC-SHA256", str(ts), credential_scope,
        hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
    ])

    secret_date = _hmac(("TC3" + secret_key).encode("utf-8"), date)
    secret_service = _hmac(secret_date, SERVICE)
    secret_signing = _hmac(secret_service, "tc3_request")
    signature = hmac.new(secret_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    headers = {
        "Authorization": "TC3-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s"
                         % (secret_id, credential_scope, signed_headers, signature),
        "Content-Type": CT,
        "Host": HOST,
        "X-TC-Action": action,
        "X-TC-Timestamp": str(ts),
        "X-TC-Version": VERSION,
        "X-TC-Region": region,
    }

    req = urllib.request.Request(
        "https://%s/" % HOST, data=body.encode("utf-8"), headers=headers, method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            data = json.loads(raw)
        except Exception:
            raise RuntimeError("HTTP %s: %s" % (e.code, raw[:400]))

    resp = data.get("Response", {})
    if "Error" in resp:
        err = resp["Error"]
        raise RuntimeError("%s: %s" % (err.get("Code"), err.get("Message")))
    return resp


def download(url: str, out_path: str):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=300) as resp:
        blob = resp.read()
    if out_path.lower().endswith(".zip") or blob[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(blob)) as zf:
            glbs = [n for n in zf.namelist() if n.lower().endswith(".glb")]
            if not glbs:
                raise RuntimeError("zip 里没有 .glb：%s" % ", ".join(zf.namelist()[:10]))
            glbs.sort(key=lambda n: zf.getinfo(n).file_size, reverse=True)
            with open(out_path, "wb") as f:
                f.write(zf.read(glbs[0]))
            return glbs[0]
    with open(out_path, "wb") as f:
        f.write(blob)
    return os.path.basename(out_path)


def save_preview(url: str, key: str):
    if not url:
        return
    try:
        os.makedirs(PREVIEW_DIR, exist_ok=True)
        out = os.path.join(PREVIEW_DIR, "%s.png" % key)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=120) as resp, open(out, "wb") as f:
            f.write(resp.read())
    except Exception as e:
        print("  (preview download failed: %s)" % e)


def poll(job_id: str, sid: str, skey: str, region: str, timeout_s: int = 1200):
    started = time.time()
    while True:
        resp = call("QueryHunyuanTo3DProJob", {"JobId": job_id}, sid, skey, region)
        status = resp.get("Status")
        if status == "DONE":
            return resp
        if status == "FAIL":
            raise RuntimeError("任务失败 %s: %s" % (resp.get("ErrorCode"), resp.get("ErrorMessage")))
        if time.time() - started > timeout_s:
            raise RuntimeError("等待超时（job 仍在服务端，可用 JobId 继续查）: %s" % job_id)
        print("  ... %s" % status, end="", flush=True)
        time.sleep(5)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--keys", default="", help="逗号分隔的模型 key，留空表示全部")
    ap.add_argument("--region", default=os.environ.get("TENCENTCLOUD_REGION", DEFAULT_REGION))
    ap.add_argument("--force", action="store_true", help="已存在的模型也重新生成")
    ap.add_argument("--dry-run", action="store_true", help="只打印计划，不调用 API")
    args = ap.parse_args()

    with open(MANIFEST, "r", encoding="utf-8") as f:
        man = json.load(f)

    wanted = [k.strip() for k in args.keys.split(",") if k.strip()]
    models = [m for m in man["models"] if not wanted or m["key"] in wanted]
    if not models:
        print("没有匹配的模型 key")
        return 1

    print("风格前缀: %s" % man["style"])
    print("地域: %s" % args.region)
    for m in models:
        out = os.path.join(ROOT, m["file"])
        state = "已存在" if os.path.exists(out) else "待生成"
        print("  - %-11s %-14s %s" % (m["key"], m["title"], state))

    if args.dry_run:
        print("\n(dry-run，没有调用 API)")
        return 0

    sid, skey = _load_credentials()
    if not sid or not skey:
        print("\n缺少腾讯云密钥。二选一：")
        print("  A. 设置环境变量 TENCENTCLOUD_SECRET_ID / TENCENTCLOUD_SECRET_KEY")
        print("  B. 新建 tools/tencent-key.json：{\"secret_id\":\"AKID...\",\"secret_key\":\"...\"}")
        print("  密钥在 https://console.cloud.tencent.com/cam/capi 创建")
        return 2

    failed = []
    for m in models:
        out = os.path.join(ROOT, m["file"])
        if os.path.exists(out) and not args.force:
            print("\n[跳过] %s 已存在" % m["key"])
            continue

        prompt = m.get("prompt_zh") or m["prompt"]
        print("\n[提交] %s —— %s" % (m["key"], m["title"]))
        print("  prompt: %s" % prompt)

        try:
            resp = call("SubmitHunyuanTo3DProJob", {
                "Prompt": prompt,
                "GenerateType": "LowPoly",
                "EnablePBR": False,
            }, sid, skey, args.region)
            job_id = resp["JobId"]
            print("  JobId = %s" % job_id)

            result = poll(job_id, sid, skey, args.region)
            files = result.get("ResultFile3Ds") or []
            if not files:
                raise RuntimeError("任务成功但没有返回文件")

            target = None
            for f in files:
                target = f
                break
            save_preview(target.get("PreviewImageUrl", ""), m["key"])

            os.makedirs(os.path.dirname(out), exist_ok=True)
            got = download(target["Url"], out)
            credits = result.get("ResultCreditConsumed")
            print("\n  [完成] %s -> %s（zip 内 %s，消耗积分 %s）"
                  % (m["key"], m["file"], got, credits))
        except Exception as e:
            print("\n  [失败] %s: %s" % (m["key"], e))
            failed.append(m["key"])

    print("")
    if failed:
        print("失败: %s" % ", ".join(failed))
        return 1
    print("全部完成。刷新游戏页面加载模型。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
