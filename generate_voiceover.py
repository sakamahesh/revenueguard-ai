"""
Generate demo voiceover using OpenAI TTS.

Usage:
  1. python generate_voiceover.py           # generate all clips
  2. python generate_voiceover.py --play     # generate + play each clip
  3. python generate_voiceover.py --combined # also stitch into one file
"""

import os, sys, pathlib
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

API_KEY = os.getenv("LITELLM_API_KEY")
BASE_URL = os.getenv("LITELLM_BASE_URL", "http://hackathon-litellm-alb-1254020773.us-east-1.elb.amazonaws.com/v1")

client = OpenAI(api_key=API_KEY, base_url=BASE_URL)

VOICE = "nova"
MODEL = "tts-1"
OUTPUT_DIR = pathlib.Path("voiceover_clips")

SCRIPT_SEGMENTS = [
    {
        "file": "01_dashboard_hook.mp3",
        "text": (
            "This is RevenueGuard AI — an autonomous rent collection agent "
            "embedded inside Entrata. Right now, ten residents are delinquent, "
            "putting eighteen thousand dollars at risk. "
            "Let me show you how AI recovers that with one click."
        ),
    },
    {
        "file": "02_delinquent_table.mp3",
        "text": (
            "Here are our delinquent residents, each scored by risk — "
            "high, medium, low. Normally, a property manager spends days "
            "calling each one. Instead, we let the agent handle it."
        ),
    },
    {
        "file": "03_campaign_launch.mp3",
        "text": (
            "One click — Start Campaign. The AI agent autonomously contacts "
            "all ten residents. Watch — it prioritizes the highest-risk tenants "
            "first, picks phone calls for high-risk, SMS for low-risk, and "
            "negotiates payment plans in real time. You can see outcomes streaming "
            "in live — paid, payment plan, no answer — all happening without "
            "any human involvement."
        ),
    },
    {
        "file": "04_voice_call_intro.mp3",
        "text": (
            "Now let me show you what one of these calls actually sounds like. "
            "The phone rings, I pick up, and the AI speaks first."
        ),
    },
    {
        "file": "05_voice_call_user.mp3",
        "text": (
            "Yeah, I know I'm behind. Can I set up a payment plan?"
        ),
    },
    {
        "file": "06_voice_call_outro.mp3",
        "text": (
            "That's a real voice conversation — not a chatbot, not a script. "
            "The AI understands context, negotiates, and adapts."
        ),
    },
    {
        "file": "07_settings_memory.mp3",
        "text": (
            "Every interaction is remembered and the agent learns — "
            "adjusting strategy, channel, and tone. "
            "The entire behavior is configurable."
        ),
    },
    {
        "file": "08_closing.mp3",
        "text": (
            "RevenueGuard AI turns weeks of manual collection into one "
            "autonomous click. One click, ten residents, eighteen thousand "
            "dollars — recovered."
        ),
    },
]


def generate_clip(segment: dict) -> pathlib.Path:
    out_path = OUTPUT_DIR / segment["file"]
    if out_path.exists():
        print(f"  ⏭  {segment['file']} already exists, skipping")
        return out_path

    print(f"  🎙  Generating {segment['file']} ...")
    response = client.audio.speech.create(
        model=MODEL,
        voice=VOICE,
        input=segment["text"],
        response_format="mp3",
        speed=1.0,
    )

    response.stream_to_file(str(out_path))
    size_kb = out_path.stat().st_size / 1024
    print(f"  ✅  {segment['file']} ({size_kb:.0f} KB)")
    return out_path


def combine_clips(clips: list[pathlib.Path], output: pathlib.Path):
    with open(output, "wb") as out:
        for clip in clips:
            out.write(clip.read_bytes())
    size_mb = output.stat().st_size / (1024 * 1024)
    print(f"\n  🎬  Combined voiceover: {output} ({size_mb:.1f} MB)")


def play_clip(path: pathlib.Path):
    os.system(f'afplay "{path}"')


def main():
    OUTPUT_DIR.mkdir(exist_ok=True)

    if not API_KEY:
        print("❌  Set LITELLM_API_KEY in .env")
        sys.exit(1)

    print(f"\n🎤  Generating {len(SCRIPT_SEGMENTS)} voiceover clips using OpenAI TTS ({VOICE})...\n")

    clips = []
    for seg in SCRIPT_SEGMENTS:
        clips.append(generate_clip(seg))

    if "--combined" in sys.argv:
        combined = OUTPUT_DIR / "full_voiceover.mp3"
        combine_clips(clips, combined)

    if "--play" in sys.argv:
        print("\n▶️  Playing clips...\n")
        for clip in clips:
            print(f"  Playing {clip.name}...")
            play_clip(clip)

    print("\n✅  Done! Clips saved in:", OUTPUT_DIR)
    print("\nTimeline:")
    for seg in SCRIPT_SEGMENTS:
        print(f"  📎  {seg['file']}")
        print(f"      \"{seg['text'][:80]}...\"" if len(seg["text"]) > 80 else f"      \"{seg['text']}\"")
    print("\nTip: Import clips into your video editor in order.")
    print("     Use --combined flag to generate a single stitched file.")


if __name__ == "__main__":
    main()
