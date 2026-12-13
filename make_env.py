"""Creates .env with strong random secrets. Run once:  python make_env.py [--demo]"""
import secrets
import sys
from pathlib import Path

env = Path(__file__).with_name(".env")
if env.exists():
    sys.exit(".env already exists. Delete it only if you also want a fresh database (docker compose down -v).")

demo = "--demo" in sys.argv
email = input("MD email [md@company.com]: ").strip() or "md@company.com"
md_password = secrets.token_urlsafe(12)
demo_password = secrets.token_urlsafe(9) if demo else ""
env.write_text(
    f"DB_PASSWORD={secrets.token_hex(24)}\n"
    f"BETTER_AUTH_SECRET={secrets.token_hex(32)}\n"
    f"INTERNAL_SECRET={secrets.token_hex(32)}\n"
    "APP_URL=http://localhost:3003\n"
    "EXTRA_ORIGINS=\n"
    f"MD_EMAIL={email}\n"
    "MD_NAME=\"Managing Director\"\n"
    f"MD_PASSWORD={md_password}\n"
    f"SEED_DEMO={'true' if demo else 'false'}\n"
    f"DEMO_PASSWORD={demo_password}\n"
)
print(f"\nCreated .env\n  MD login:    {email}\n  MD password: {md_password}")
if demo:
    print(f"  Demo users:  priya@demo.local (IT manager), daniel@demo.local (IT employee), ...\n  Demo password: {demo_password}")
print("\nNow run:  docker compose up -d --build\nThen open: http://localhost:3003")
