"""
Automated demo recorder: Selenium navigates the app in sync with voiceover audio.

HOW TO USE:
  1. Make sure backend is running:  cd backend && uvicorn main:app --reload
  2. Start QuickTime screen recording (Cmd+Shift+5 → Record Entire Screen)
  3. Run:  python3 record_demo.py
  4. The script opens Chrome, plays audio, and navigates automatically.
  5. Stop QuickTime recording when the script finishes.

The browser opens in a fixed 1280x800 window for consistent framing.
"""

import os, time, subprocess, pathlib, threading
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

BASE_URL = "http://localhost:8000"
CLIPS_DIR = pathlib.Path(__file__).parent / "voiceover_clips"

CLIP_DURATIONS = {
    "01_dashboard_hook.mp3": 13.78,
    "02_delinquent_table.mp3": 10.30,
    "03_campaign_launch.mp3": 21.14,
    "04_voice_call_intro.mp3": 6.34,
    "05_voice_call_user.mp3": 2.86,
    "06_voice_call_outro.mp3": 6.91,
    "07_settings_memory.mp3": 7.97,
    "08_closing.mp3": 8.66,
}


def play_audio(clip_name):
    path = CLIPS_DIR / clip_name
    subprocess.Popen(["afplay", str(path)])


def wait(seconds):
    time.sleep(seconds)


def click_nav_tab(driver, tab_label):
    """Click a main navigation tab by its visible text."""
    tabs = driver.find_elements(By.CSS_SELECTOR, ".ent-nav-item")
    for tab in tabs:
        if tab_label.lower() in tab.text.lower():
            driver.execute_script("arguments[0].click();", tab)
            return
    raise Exception(f"Nav tab '{tab_label}' not found")


def click_sub_tab(driver, sub_label):
    """Click a sub-navigation tab by its visible text. Checks all subnav bars."""
    subs = driver.find_elements(By.CSS_SELECTOR, ".ent-subnav-item")
    for sub in subs:
        try:
            txt = sub.get_attribute("textContent") or sub.text
            if sub_label.lower() in txt.lower():
                driver.execute_script("arguments[0].scrollIntoView({block:'center'});", sub)
                wait(0.2)
                driver.execute_script("arguments[0].click();", sub)
                return
        except Exception:
            continue
    raise Exception(f"Sub tab '{sub_label}' not found")


def click_button_by_text(driver, text, timeout=10):
    """Click a button containing specific text, with retry."""
    for _ in range(timeout * 2):
        buttons = driver.find_elements(By.TAG_NAME, "button")
        for btn in buttons:
            try:
                btn_text = btn.get_attribute("textContent") or btn.text
                if text.lower() in btn_text.lower():
                    driver.execute_script("arguments[0].scrollIntoView({block:'center'});", btn)
                    wait(0.3)
                    driver.execute_script("arguments[0].click();", btn)
                    return
            except Exception:
                continue
        time.sleep(0.5)
    raise Exception(f"Button with text '{text}' not found after {timeout}s")


def slow_scroll(driver, pixels, duration=2.0, steps=20):
    """Smooth scroll down by pixels over duration seconds."""
    step_px = pixels / steps
    step_delay = duration / steps
    for _ in range(steps):
        driver.execute_script(f"window.scrollBy(0, {step_px});")
        time.sleep(step_delay)


def highlight_element(driver, css_selector, duration=1.5):
    """Briefly highlight an element with a glowing border."""
    try:
        el = driver.find_element(By.CSS_SELECTOR, css_selector)
        driver.execute_script("""
            arguments[0].style.transition = 'box-shadow 0.3s ease';
            arguments[0].style.boxShadow = '0 0 20px 4px rgba(99,102,241,0.6)';
        """, el)
        time.sleep(duration)
        driver.execute_script("arguments[0].style.boxShadow = '';", el)
    except Exception:
        pass


def main():
    print("\n🎬  RevenueGuard AI — Automated Demo Recording")
    print("=" * 50)
    print("1. Start your screen recorder NOW (Cmd+Shift+5)")
    print("2. Press ENTER when recording has started...")
    input()

    opts = Options()
    opts.binary_location = "/Applications/Google Chrome 2.app/Contents/MacOS/Google Chrome"
    opts.add_argument("--window-size=1280,800")
    opts.add_argument("--disable-infobars")
    opts.add_argument("--disable-extensions")
    opts.add_argument("--autoplay-policy=no-user-gesture-required")
    opts.add_experimental_option("excludeSwitches", ["enable-automation"])
    opts.add_experimental_option("useAutomationExtension", False)

    print("🚀  Launching Chrome...")
    driver = webdriver.Chrome(options=opts)
    driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {
        "source": "Object.defineProperty(navigator, 'webdriver', {get: () => undefined})"
    })

    waiter = WebDriverWait(driver, 10)

    try:
        # ─────────────────────────────────────────────────────────
        # SCENE 1: Dashboard (13.78s)
        # ─────────────────────────────────────────────────────────
        print("\n📍  Scene 1: Dashboard")
        driver.get(BASE_URL)
        wait(2)

        play_audio("01_dashboard_hook.mp3")
        wait(1)

        # Highlight the KPI cards
        highlight_element(driver, ".kpi-grid", 3)

        # Slow scroll to show dashboard content
        slow_scroll(driver, 300, duration=4)
        wait(2)

        # Scroll back up
        driver.execute_script("window.scrollTo({top: 0, behavior: 'smooth'});")
        wait(3.78)

        # ─────────────────────────────────────────────────────────
        # SCENE 2: Setup > Resident Portal > Delinquent (10.30s)
        # ─────────────────────────────────────────────────────────
        print("📍  Scene 2: Delinquent Table")
        play_audio("02_delinquent_table.mp3")
        wait(0.3)

        click_nav_tab(driver, "Setup")
        wait(1)

        click_sub_tab(driver, "Resident Portal")
        wait(1)

        # Click Delinquent inner tab
        click_sub_tab(driver, "Delinquent")
        wait(1)

        # Highlight the risk badges
        slow_scroll(driver, 200, duration=3)
        wait(1)

        driver.execute_script("window.scrollTo({top: 0, behavior: 'smooth'});")
        wait(3)

        # ─────────────────────────────────────────────────────────
        # SCENE 3: Campaign Launch (21.14s)
        # ─────────────────────────────────────────────────────────
        print("📍  Scene 3: Campaign Launch")
        play_audio("03_campaign_launch.mp3")
        wait(0.5)

        # Campaign is the default inner tab on Resident Portal, just wait for render
        wait(2)

        # Click the big green campaign button via JS (handles emoji text)
        driver.execute_script("""
            const btns = document.querySelectorAll('button');
            for (const b of btns) {
                if (b.textContent.includes('Campaign') && b.style.background.includes('gradient')) {
                    b.scrollIntoView({block: 'center'});
                    b.click();
                    break;
                }
            }
        """)
        print("  Clicked campaign button via JS")
        wait(1)

        # Watch the campaign progress update live for ~17 seconds
        for i in range(6):
            wait(3)
            # Scroll slightly to show new results appearing
            slow_scroll(driver, 80, duration=0.5)

        driver.execute_script("window.scrollTo({top: 0, behavior: 'smooth'});")
        wait(0.14)

        # ─────────────────────────────────────────────────────────
        # SCENE 4: Voice Call — Phone rings (6.34s)
        # ─────────────────────────────────────────────────────────
        print("📍  Scene 4: Voice Call Setup")
        play_audio("04_voice_call_intro.mp3")
        wait(0.5)

        # Switch to Delinquent tab
        click_sub_tab(driver, "Delinquent")
        wait(1)

        # Click the first Call button (📞 Call)
        call_buttons = driver.find_elements(By.CSS_SELECTOR, ".btn-success.btn-sm")
        if call_buttons:
            driver.execute_script("arguments[0].click();", call_buttons[0])
        wait(1)

        # Phone simulator appears with ringtone — let it ring
        wait(2)

        # Click the Answer button (green ☎ button)
        try:
            answer_btn = waiter.until(
                EC.element_to_be_clickable((By.CSS_SELECTOR, ".phone-accept"))
            )
            driver.execute_script("arguments[0].click();", answer_btn)
        except Exception:
            pass
        wait(1.84)

        # ─────────────────────────────────────────────────────────
        # SCENE 5: User speaks (2.86s)
        # ─────────────────────────────────────────────────────────
        print("📍  Scene 5: User Response")
        play_audio("05_voice_call_user.mp3")

        # The AI should be speaking now, wait for it
        wait(2.86)

        # ─────────────────────────────────────────────────────────
        # SCENE 6: Voice Call Outro (6.91s)
        # ─────────────────────────────────────────────────────────
        print("📍  Scene 6: Voice Call Outro")
        play_audio("06_voice_call_outro.mp3")

        # Let the call run for a few seconds showing the active UI
        wait(5)

        # End the call
        try:
            end_btn = driver.find_element(By.CSS_SELECTOR, ".phone-ctrl-end")
            driver.execute_script("arguments[0].click();", end_btn)
        except Exception:
            pass
        wait(1.91)

        # ─────────────────────────────────────────────────────────
        # SCENE 7: Settings & Memory (7.97s)
        # ─────────────────────────────────────────────────────────
        print("📍  Scene 7: Settings & Memory")
        play_audio("07_settings_memory.mp3")
        wait(0.5)

        # Close the phone panel
        try:
            close_btn = driver.find_element(By.CSS_SELECTOR, ".phone-panel-close")
            driver.execute_script("arguments[0].click();", close_btn)
        except Exception:
            pass
        wait(0.5)

        # Click Settings tab
        click_sub_tab(driver, "Settings")
        wait(1)

        # Scroll through settings to show configurable fields
        slow_scroll(driver, 400, duration=4)
        wait(1.97)

        # ─────────────────────────────────────────────────────────
        # SCENE 8: Closing — Dashboard (8.66s)
        # ─────────────────────────────────────────────────────────
        print("📍  Scene 8: Closing")
        play_audio("08_closing.mp3")
        wait(0.5)

        driver.execute_script("window.scrollTo({top: 0, behavior: 'smooth'});")
        wait(0.5)

        # Navigate back to Dashboard
        click_nav_tab(driver, "Dashboard")
        wait(1)

        # Highlight KPIs one final time
        highlight_element(driver, ".kpi-grid", 4)

        wait(2.66)

        # ─────────────────────────────────────────────────────────
        print("\n" + "=" * 50)
        print("✅  Demo complete! Stop your screen recorder now.")
        print("=" * 50)
        wait(3)

    except Exception as e:
        print(f"\n❌  Error during recording: {e}")
        import traceback
        traceback.print_exc()
    finally:
        wait(2)
        driver.quit()
        print("🎬  Browser closed. Your recording is ready!")


if __name__ == "__main__":
    main()
