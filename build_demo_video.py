"""
Build the final 1:30 demo video from the raw screen recording.
Cuts segments from the raw video and overlays TTS voiceover.

Usage:  python3 build_demo_video.py
Output: ~/Desktop/RevenueGuard_AI_Demo.mp4
"""

import os, pathlib, subprocess, shutil
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

SRC = pathlib.Path("/tmp/demo_raw.mov")
OUT_DIR = pathlib.Path("/tmp/demo_build")
FINAL = pathlib.Path.home() / "Desktop" / "RevenueGuard_AI_Demo.mp4"

API_KEY = os.getenv("LITELLM_API_KEY")
BASE_URL = os.getenv("LITELLM_BASE_URL")
tts = OpenAI(api_key=API_KEY, base_url=BASE_URL)

# ── VIDEO SEGMENTS (from raw recording) ──────────────────────────
# Each: (label, start_sec, end_sec, voiceover_text)
SEGMENTS = [
    # ── PART 1: Campaign Launch (0:00 - 0:18) ──
    (
        "01_campaign_start",
        2, 8,
        "RevenueGuard AI — autonomous rent collection inside Entrata. "
        "One click launches a campaign across all delinquent residents."
    ),
    (
        "02_campaign_progress",
        28, 35,
        "The agent prioritizes high-risk first. Phone for high-risk, "
        "SMS for low-risk. Results stream in live."
    ),
    (
        "03_campaign_results",
        72, 78,
        "Seventeen hundred recovered. Follow-ups auto-scheduled."
    ),

    # ── PART 2: Transition to Call (0:18 - 0:22) ──
    (
        "04_delinquent_table",
        105, 109,
        "Now let's hear an actual AI call."
    ),

    # ── PART 3: VOICE CALL — Liam Walker (0:22 - 0:52) = 30 sec ──
    (
        "05_call_start",
        222, 232,
        "The AI calls Liam Walker, owing twenty-one ninety. "
        "It greets him and explains the balance."
    ),
    (
        "06_call_speaking",
        267, 277,
        "Natural voice. It listens, understands context, "
        "and responds intelligently."
    ),
    (
        "07_call_negotiate",
        293, 303,
        "Liam asks to split. The AI negotiates — one thousand "
        "now, the rest next month."
    ),

    # ── PART 4: Transcript Proof (0:52 - 1:03) ──
    (
        "08_transcript",
        372, 382,
        "Full conversation transcript. AI identified intent, "
        "offered a plan, confirmed, and closed. Fully autonomous."
    ),

    # ── PART 5: Settings + Closing (1:03 - 1:20) ──
    (
        "09_settings",
        187, 195,
        "Fully configurable — voice, thresholds, persona, LLM model. "
        "It learns from every call."
    ),
    (
        "10_closing",
        393, 400,
        "RevenueGuard AI. One click. Ten residents. Eighteen thousand "
        "dollars. Recovered."
    ),
]


def generate_tts(text: str, out_path: pathlib.Path):
    if out_path.exists():
        print(f"  ⏭  {out_path.name} exists")
        return
    print(f"  🎙  Generating {out_path.name}...")
    resp = tts.audio.speech.create(
        model="tts-1", voice="nova", input=text,
        response_format="mp3", speed=1.05,
    )
    resp.stream_to_file(str(out_path))
    print(f"  ✅  {out_path.name}")


def run(cmd, desc=""):
    if desc:
        print(f"  🔧  {desc}")
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if r.returncode != 0:
        print(f"  ❌  FAILED: {r.stderr[:200]}")
    return r.returncode == 0


def get_duration(path):
    r = subprocess.run(
        f'ffprobe -v error -show_entries format=duration -of csv=p=0 "{path}"',
        shell=True, capture_output=True, text=True
    )
    return float(r.stdout.strip())


def main():
    OUT_DIR.mkdir(exist_ok=True)
    vo_dir = OUT_DIR / "voiceover"
    seg_dir = OUT_DIR / "segments"
    vo_dir.mkdir(exist_ok=True)
    seg_dir.mkdir(exist_ok=True)

    print("\n🎤  Step 1: Generate voiceover clips\n")
    for seg in SEGMENTS:
        label, _, _, text = seg
        generate_tts(text, vo_dir / f"{label}.mp3")

    print("\n✂️   Step 2: Cut video segments\n")
    segment_files = []
    for seg in SEGMENTS:
        label, start, end, text = seg
        vo_path = vo_dir / f"{label}.mp3"
        vo_dur = get_duration(str(vo_path))
        vid_dur = end - start

        # Use whichever is longer: voiceover or video clip
        target_dur = max(vo_dur, vid_dur)

        seg_video = seg_dir / f"{label}_video.mp4"
        seg_audio = seg_dir / f"{label}_audio.mp4"
        seg_final = seg_dir / f"{label}.mp4"

        # Cut video segment (pad if voiceover is longer)
        if not seg_final.exists():
            run(
                f'ffmpeg -y -ss {start} -i "{SRC}" -t {target_dur} '
                f'-vf "scale=1920:1080:force_original_aspect_ratio=decrease,'
                f'pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30" '
                f'-c:v libx264 -preset fast -crf 23 -an '
                f'"{seg_video}"',
                f"Cut {label} ({start}s-{end}s, {target_dur:.1f}s)"
            )

            # Merge voiceover onto video (replace original audio)
            run(
                f'ffmpeg -y -i "{seg_video}" -i "{vo_path}" '
                f'-filter_complex "[1:a]apad[a]" '
                f'-map 0:v -map "[a]" '
                f'-c:v copy -c:a aac -shortest '
                f'"{seg_final}"',
                f"Add voiceover to {label}"
            )

            # Cleanup intermediate
            seg_video.unlink(missing_ok=True)

        segment_files.append(seg_final)
        dur = get_duration(str(seg_final))
        print(f"  📎  {label}: {dur:.1f}s")

    total = sum(get_duration(str(f)) for f in segment_files)
    print(f"\n  📊  Total duration: {total:.1f}s")

    print("\n🎬  Step 3: Concatenate all segments\n")
    concat_file = OUT_DIR / "concat.txt"
    with open(concat_file, "w") as f:
        for sf in segment_files:
            f.write(f"file '{sf}'\n")

    run(
        f'ffmpeg -y -f concat -safe 0 -i "{concat_file}" '
        f'-c:v libx264 -preset medium -crf 22 '
        f'-c:a aac -b:a 128k '
        f'-movflags +faststart '
        f'"{FINAL}"',
        "Concatenate into final video"
    )

    final_dur = get_duration(str(FINAL))
    final_size = FINAL.stat().st_size / (1024 * 1024)
    print(f"\n{'='*50}")
    print(f"✅  Final video: {FINAL}")
    print(f"   Duration: {int(final_dur//60)}:{int(final_dur%60):02d}")
    print(f"   Size: {final_size:.1f} MB")
    print(f"{'='*50}\n")


if __name__ == "__main__":
    main()
