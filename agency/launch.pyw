"""Open the agency in the browser; start the dashboard first if it is not running. The Desktop shortcut "agency" runs this.

    pythonw agency/launch.pyw          (no console window)

- If http://127.0.0.1:8765 already answers as the agency dashboard, it just opens the office page.
- Otherwise it starts `agency/server/app.py --port 8765` in the background (log: agency/workspace/server.log), waits
  until it answers (up to 30 s), then opens the page.
- If something else holds port 8765, it does not start a second server; it shows a message box instead.
"""
import json
import os
import subprocess
import sys
import time
import urllib.request
import webbrowser

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8765
URL = "http://127.0.0.1:%d" % PORT


def state():
    """'ours' when the agency dashboard answers, 'other' when something else answers, None when nothing does."""
    try:
        with urllib.request.urlopen(URL + "/api/roster", timeout=2) as r:
            return "ours" if "agents" in json.loads(r.read().decode("utf-8")) else "other"
    except urllib.error.HTTPError:
        return "other"
    except Exception:
        return None


def message(text):
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, "agency", 0x30)
    except Exception:
        print(text)


def main():
    s = state()
    if s == "other":
        message("Port %d is used by another program, so the agency dashboard cannot start." % PORT)
        return 1
    if s is None:
        work = os.path.join(REPO, "agency", "workspace")
        os.makedirs(work, exist_ok=True)
        log = open(os.path.join(work, "server.log"), "ab")
        py = sys.executable
        if py.lower().endswith("pythonw.exe"):   # the server prints; give it the console-less python anyway
            py = py[:-len("pythonw.exe")] + "python.exe" if os.path.exists(py[:-len("pythonw.exe")] + "python.exe") else py
        subprocess.Popen([py, os.path.join(REPO, "agency", "server", "app.py"), "--port", str(PORT)], cwd=REPO,
                         stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "DETACHED_PROCESS", 0))
        for _ in range(60):
            time.sleep(0.5)
            if state() == "ours":
                break
        else:
            message("The agency dashboard did not start within 30 s. See agency/workspace/server.log.")
            return 1
    webbrowser.open(URL + "/office.html")
    return 0


if __name__ == "__main__":
    sys.exit(main())
