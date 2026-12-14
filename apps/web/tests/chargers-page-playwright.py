"""
独立浏览器组件测试：用 Playwright + Microsoft Edge 加载真实的 ChargersPage（React StrictMode 开发态）。
验证：
- 小程序风格列表页（4 宫格 KPI、站点卡、快捷收藏/提醒、isfdz totalPorts=0 不隐藏、无 999999）
- 全空 connectors（isfdz totalPorts=0 与 totalPorts>0）不渲染空白插口网格、展示站级统计与现场指示灯提示
- 部分设备缺失 connectors 时首屏展示缺失设备数量并渲染已有设备的竖向插口阵列
- 跨设备重复 connectorId（0 / 1 / 01）原样展示且无 React duplicate key warning
- 点击竖向插口进入单插口详情页：12 小时封顶文案、超时如实展示、单口提醒 kind='port' 回读与 NOTIFY_DISABLED
- 服务端 stale=true 与本机离线缓存 localCache=true 的独立文案区分
"""
from __future__ import annotations

import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB_DIR = Path(__file__).resolve().parent.parent
PORT = 5189
BASE_URL = f"http://127.0.0.1:{PORT}/tests/chargers-page-harness.html"


def wait_for_server(url: str, server: subprocess.Popen[str], timeout_s: float = 20.0) -> None:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.time() + timeout_s
    last_err = None
    while time.time() < deadline:
        if server.poll() is not None:
            out, err = server.communicate(timeout=2)
            raise RuntimeError(f"Vite exited early ({server.returncode}):\nSTDOUT:\n{out}\nSTDERR:\n{err}")
        try:
            with opener.open(url, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception as exc:
            last_err = exc
        time.sleep(0.3)
    raise RuntimeError(f"Vite dev server did not start within {timeout_s}s: {last_err}")


def main() -> int:
    vite_bin = WEB_DIR / "node_modules" / "vite" / "bin" / "vite.js"
    server = subprocess.Popen(
        ["node", str(vite_bin), "--port", str(PORT), "--strictPort", "--host", "127.0.0.1"],
        cwd=str(WEB_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    console_errors: list[str] = []
    console_warnings: list[str] = []
    page_errors: list[str] = []

    try:
        wait_for_server(BASE_URL, server)
        with sync_playwright() as p:
            browser = p.chromium.launch(
                channel="msedge",
                headless=True,
                args=["--no-proxy-server"],
            )
            context = browser.new_context(viewport={"width": 412, "height": 915})
            page = context.new_page()

            page.on(
                "console",
                lambda msg: (
                    console_errors.append(msg.text)
                    if msg.type == "error"
                    else console_warnings.append(msg.text)
                    if msg.type == "warning"
                    else None
                ),
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            # 1. 列表页校验（正常在线态）
            page.goto(BASE_URL, wait_until="networkidle")
            dev_mode = page.evaluate("Boolean(window.__HARNESS_DEV_MODE__)")
            assert dev_mode is True, "Harness must run in React DEV mode to surface key warnings"

            body_text = page.locator("body").inner_text()
            assert "充电站" in body_text and "总接口" in body_text and "空闲中" in body_text and "充电中" in body_text
            assert "电桩遥测在线" in body_text
            assert "测试大功率全空零口" in body_text, "totalPorts=0 isfdz station must not be hidden"
            assert "测试大功率全空有口" in body_text
            assert "测试大功率部分缺失" in body_text
            assert "乾园8号楼" in body_text
            assert "未接入插口数据" in body_text
            assert "距离未知" in body_text
            assert "999999" not in body_text, "sentinel distance 999999 leaked to UI"
            assert "排队" not in body_text, "fabricated queue copy must never appear"
            print("[PASS] 1. Mini-program style list + 4 KPI cards + totalPorts=0 visible + no 999999")

            # 2. 全空 connectors（totalPorts=0）
            page.get_by_role("button", name="查看 测试大功率全空零口").click()
            page.locator("p.cc-coverage").wait_for(state="visible", timeout=5000)
            detail_text = page.locator("body").inner_text()
            assert "站级数据 · 空闲 0 / 总端口 0。该站未提供插口明细，请以现场设备指示灯为准。" in detail_text
            assert page.locator(".cc-port-grid").count() == 0, "all-empty connectors must not render port grid"
            assert page.locator(".cc-port-col").count() == 0
            empty_cards = page.evaluate(
                "[...document.querySelectorAll('.card')].filter(el => el.children.length === 0 && !el.textContent.trim()).length"
            )
            assert empty_cards == 0, f"found {empty_cards} empty .card containers"
            print("[PASS] 2. All-empty connectors (totalPorts=0) shows site notice and no empty grid")

            page.get_by_role("button", name="返回").click()
            page.get_by_role("button", name="查看 测试大功率全空有口").wait_for(state="visible")

            # 3. 全空 connectors（totalPorts=4, freePorts=2）
            page.get_by_role("button", name="查看 测试大功率全空有口").click()
            page.locator("p.cc-coverage").wait_for(state="visible", timeout=5000)
            detail_text = page.locator("body").inner_text()
            assert "站级数据 · 空闲 2 / 总端口 4。该站未提供插口明细，请以现场设备指示灯为准。" in detail_text
            assert page.locator(".cc-port-grid").count() == 0
            print("[PASS] 3. All-empty connectors (totalPorts>0) shows site counts and LED notice")

            page.get_by_role("button", name="返回").click()
            page.get_by_role("button", name="查看 测试大功率部分缺失").wait_for(state="visible")

            # 4. 部分设备缺失 connectors + 竖向阵列 + 点插口进单口详情（验证 >12h）
            page.get_by_role("button", name="查看 测试大功率部分缺失").click()
            page.locator("p.cc-coverage").wait_for(state="visible", timeout=5000)
            detail_text = page.locator("body").inner_text()
            assert "站级数据 · 空闲 3 / 总端口 10。另有 2 台设备未提供插口明细，请以现场设备指示灯为准。" in detail_text
            assert page.locator(".cc-device-card").count() == 2, "only devices with connectors should render port grids"
            assert "2DL-A" in detail_text and "2DL-C" in detail_text
            assert page.locator(".cc-port-col").count() == 3
            assert "已超过 12 小时" in detail_text

            # 点 2DL-C 的 1 号口（1500 分钟 > 12h）进入单插口详情页
            page.locator("section[aria-label='设备 2DL-C'] .cc-port-col").first.click()
            page.locator(".cc-port-hero").wait_for(state="visible", timeout=5000)
            port_text = page.locator("body").inner_text()
            assert "2DL-C · 1 号口" in port_text
            assert "25 小时" in port_text
            assert "已超过预计的 12 小时" in port_text
            assert "预计最多充 12 小时" in port_text
            assert "单次上限" not in port_text and "单次安全上限" not in port_text
            widths = page.evaluate("[...document.querySelectorAll('.cc-occ-fill')].map(el => el.style.width)")
            assert "100%" in widths, f"expected 100% capped progress bar, got {widths}"

            # 单口提醒回读闭环（kind=port）
            page.get_by_role("button", name="提醒我一次").click()
            page.get_by_role("button", name="取消提醒").wait_for(state="visible", timeout=3000)
            page.get_by_role("button", name="取消提醒").click()
            page.get_by_role("button", name="提醒我一次").wait_for(state="visible", timeout=3000)
            print("[PASS] 4. Partial missing connectors + port detail >12h + single-port notify readback")

            # 从单口详情返回站点详情，再返回列表
            page.get_by_role("button", name="返回").click()
            page.locator("p.cc-coverage").wait_for(state="visible", timeout=3000)
            page.get_by_role("button", name="返回").click()
            page.get_by_role("button", name="查看 乾园8号楼").wait_for(state="visible")

            # 5. 多设备重复 connectorId ('0', '1', '01') 原号保留 + 收藏/提醒回读 + NOTIFY_DISABLED
            page.get_by_role("button", name="查看 乾园8号楼").click()
            page.locator(".cc-device-card").first.wait_for(state="visible", timeout=5000)
            detail_text = page.locator("body").inner_text()
            assert page.locator(".cc-device-card").count() == 2
            assert page.locator(".cc-port-col").count() == 6
            assert "00 号口" not in detail_text
            assert page.locator(".cc-port-col[aria-label^='0 号口']").count() == 2
            assert page.locator(".cc-port-col[aria-label^='1 号口']").count() == 2
            assert page.locator(".cc-port-col[aria-label^='01 号口']").count() == 2
            assert "SGR-A" in detail_text and "SGR-B" in detail_text
            assert "推荐 1 号" in detail_text and "推荐 0 号" in detail_text

            # 站点收藏与提醒回读
            page.get_by_role("button", name="收藏楼栋").click()
            page.get_by_role("button", name="已收藏").wait_for(state="visible", timeout=3000)
            page.get_by_role("button", name="已收藏").click()
            page.get_by_role("button", name="收藏楼栋").wait_for(state="visible", timeout=3000)

            page.get_by_role("button", name="空了提醒我一次").click()
            page.get_by_role("button", name="已订阅提醒").wait_for(state="visible", timeout=3000)
            page.get_by_role("button", name="已订阅提醒").click()
            page.get_by_role("button", name="空了提醒我一次").wait_for(state="visible", timeout=3000)

            page.evaluate("window.__SET_NOTIFY_DISABLED__(true)")
            page.get_by_role("button", name="空了提醒我一次").click()
            disabled_btn = page.get_by_role("button", name="提醒未启用")
            disabled_btn.wait_for(state="visible", timeout=3000)
            assert disabled_btn.is_disabled(), "NOTIFY_DISABLED must disable subscribe button"
            print("[PASS] 5. Cross-device duplicate connectorId ('0','1','01') + site fav/notify + NOTIFY_DISABLED")

            # 6. 矢量图定位测距：有坐标的 cdz/zzsx 实时计算米数，无坐标的 isfdz 保持距离未知
            page.get_by_role("button", name="返回").click()
            cdz_card = page.locator("article.cc-station-card", has_text="测试CDZ有坐标站点")
            cdz_card.wait_for(state="visible", timeout=3000)
            isfdz_card = page.locator("article.cc-station-card", has_text="测试大功率全空零口")
            assert "距离未知" in cdz_card.inner_text()
            page.get_by_role("button", name="定位测距").click()
            page.get_by_role("button", name="已定位").wait_for(state="visible", timeout=3000)
            cdz_after = cdz_card.inner_text()
            assert "距离未知" not in cdz_after and (" m" in cdz_after or " km" in cdz_after), f"expected live distance on cdz card, got: {cdz_after}"
            assert "距离未知" in isfdz_card.inner_text(), "isfdz without coords must stay 距离未知"
            print("[PASS] 6. Live GPS distance computes real meters for cdz/zzsx and keeps isfdz as 距离未知")

            # 7. 服务端 stale=true 与 本机离线缓存 localCache=true 语义区分
            page.goto(BASE_URL + "?stale=1", wait_until="networkidle")
            stale_text = page.locator("body").inner_text()
            assert "后端部分平台采集延迟，当前显示服务端上次同步数据。" in stale_text
            assert "服务端缓存延迟" in stale_text
            assert "（服务端缓存）" in stale_text
            assert "（本地离线缓存）" not in stale_text

            page.goto(BASE_URL + "?stale=1&localCache=1&error=%E7%BD%91%E7%BB%9C%E8%B6%85%E6%97%B6", wait_until="networkidle")
            local_text = page.locator("body").inner_text()
            assert "网络超时，当前显示本机离线缓存。" in local_text
            assert "本地离线缓存" in local_text
            assert "（本地离线缓存）" in local_text
            assert "12s 前采集" not in local_text, "local offline cache must not show stale live ageSec"
            print("[PASS] 7. Backend stale vs local offline cache messages clearly distinguished")

            # 8. React key warning & 控制台零异常断言
            all_logs = console_errors + console_warnings + page_errors
            key_warnings = [m for m in all_logs if "same key" in m.lower() or 'unique "key"' in m.lower() or "key prop" in m.lower()]
            assert not key_warnings, f"React key warnings detected: {key_warnings}"
            assert not page_errors, f"Uncaught page errors: {page_errors}"
            assert not console_errors, f"Console errors detected: {console_errors}"
            print(f"[PASS] 8. Zero React key warnings / console errors / page errors (warnings={len(console_warnings)})")

            browser.close()
        return 0
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


if __name__ == "__main__":
    sys.exit(main())
