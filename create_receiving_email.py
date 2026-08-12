from __future__ import annotations

import argparse
import json
import secrets
import string
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

API_BASE = "https://api.mail.tm"


def http_json(
    path: str,
    *,
    method: str = "GET",
    payload: dict | None = None,
    token: str | None = None,
) -> dict:
    url = f"{API_BASE}{path}"
    headers = {"Accept": "application/json"}
    data = None

    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")

    if token:
        headers["Authorization"] = f"Bearer {token}"

    request = urllib.request.Request(url, data=data, headers=headers, method=method)

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(
            f"Mail.tm API returned HTTP {exc.code} for {path}: {detail}"
        ) from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Network error while calling {url}: {exc.reason}") from exc

    if not raw:
        return {}

    return json.loads(raw.decode("utf-8"))


def collection_items(data: dict | list) -> list[dict]:
    if isinstance(data, list):
        return [item for item in data if isinstance(item, dict)]

    for key in ("hydra:member", "member", "items"):
        value = data.get(key)
        if isinstance(value, list):
            return value
    return []


def generate_username(length: int = 12) -> str:
    alphabet = string.ascii_lowercase + string.digits
    return secrets.choice(string.ascii_lowercase) + "".join(
        secrets.choice(alphabet) for _ in range(length - 1)
    )


def generate_password(length: int = 20) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def choose_domain(preferred: str | None) -> str:
    domains = collection_items(http_json("/domains"))
    active_domains = [
        item["domain"]
        for item in domains
        if item.get("domain") and item.get("isActive") and not item.get("isPrivate")
    ]

    if not active_domains:
        raise RuntimeError("No active public domains are currently available.")

    if preferred:
        if preferred not in active_domains:
            available = ", ".join(active_domains)
            raise RuntimeError(
                f"Domain '{preferred}' is not available. Current public domains: {available}"
            )
        return preferred

    return active_domains[0]


def create_account(address: str, password: str) -> dict:
    return http_json(
        "/accounts",
        method="POST",
        payload={"address": address, "password": password},
    )


def create_token(address: str, password: str) -> str:
    response = http_json(
        "/token",
        method="POST",
        payload={"address": address, "password": password},
    )
    token = response.get("token")
    if not token:
        raise RuntimeError(f"Token response did not include a token: {response}")
    return token


def list_messages(token: str) -> list[dict]:
    return collection_items(http_json("/messages", token=token))


def get_message(token: str, message_id: str) -> dict:
    return http_json(f"/messages/{message_id}", token=token)


def build_address(prefix: str | None, domain: str) -> str:
    return f"{(prefix or generate_username())}@{domain}"


def print_mailbox_info(mailbox_info: dict) -> None:
    print("New inbox created")
    print(f"Address   : {mailbox_info['address']}")
    print(f"Password  : {mailbox_info['password']}")
    print(f"Account ID: {mailbox_info['account_id']}")
    print(f"Saved to  : {mailbox_info['saved_to']}")
    print("Service   : mail.tm")
    print("Docs      : https://docs.mail.tm/")


def save_mailbox_info(path: Path, mailbox_info: dict) -> None:
    path.write_text(json.dumps(mailbox_info, indent=2), encoding="utf-8")


def load_mailbox_info(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def format_sender(message: dict) -> str:
    sender = message.get("from") or {}
    name = sender.get("name") or ""
    address = sender.get("address") or "unknown@unknown"
    if name:
        return f"{name} <{address}>"
    return address


def render_message(message: dict, *, show_html: bool) -> None:
    print("-" * 72)
    print(f"From    : {format_sender(message)}")
    print(f"Subject : {message.get('subject') or '(no subject)'}")
    print(f"Received: {message.get('createdAt') or 'unknown'}")

    body_text = (message.get("text") or "").strip()
    html_variants = message.get("html") or []
    if not body_text and show_html and html_variants:
        first_html = html_variants[0]
        if isinstance(first_html, str):
            body_text = first_html.strip()

    if not body_text:
        body_text = "(empty body)"

    print("Body:")
    print(body_text)

    attachments = message.get("attachments") or []
    if attachments:
        attachment_names = ", ".join(
            item.get("filename", "unnamed-attachment") for item in attachments
        )
        print(f"Attachments: {attachment_names}")


def watch_inbox(
    token: str,
    *,
    poll_seconds: float,
    show_html: bool,
    max_checks: int,
) -> None:
    print()
    print(
        f"Watching inbox every {poll_seconds:g} seconds. Press Ctrl+C to stop."
    )

    seen_message_ids: set[str] = set()
    checks = 0

    while True:
        messages = list_messages(token)
        current_ids = {message["id"] for message in messages if message.get("id")}
        new_ids = current_ids - seen_message_ids

        if new_ids:
            for message in messages:
                message_id = message.get("id")
                if message_id not in new_ids:
                    continue
                render_message(get_message(token, message_id), show_html=show_html)
                seen_message_ids.add(message_id)
        elif checks == 0 or checks % 6 == 0:
            print("No new mail yet.")

        checks += 1
        if max_checks and checks >= max_checks:
            print("Stopped after reaching the requested number of checks.")
            return

        time.sleep(poll_seconds)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Create a brand new mailbox that can receive email via mail.tm."
    )
    parser.add_argument(
        "--domain",
        help="Optional domain from the currently available public mail.tm domains.",
    )
    parser.add_argument(
        "--address-prefix",
        help="Optional custom text before the @ sign. If omitted, a random one is generated.",
    )
    parser.add_argument(
        "--password",
        help="Optional password. If omitted, a secure random password is generated.",
    )
    parser.add_argument(
        "--save-to",
        default="new_mailbox.json",
        help="Where to save the created mailbox credentials. Default: new_mailbox.json",
    )
    parser.add_argument(
        "--reuse-file",
        help="Load a previously saved mailbox JSON file and watch that inbox instead of creating a new one.",
    )
    parser.add_argument(
        "--poll-seconds",
        type=float,
        default=10.0,
        help="How often to check for new mail while watching. Default: 10",
    )
    parser.add_argument(
        "--max-checks",
        type=int,
        default=0,
        help="Optional limit for watch loops. 0 means keep watching until Ctrl+C.",
    )
    parser.add_argument(
        "--show-html",
        action="store_true",
        help="If text/plain is empty, print the first HTML body variant.",
    )
    parser.add_argument(
        "--no-watch",
        action="store_true",
        help="Create the inbox and exit without polling the mailbox.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    if args.reuse_file:
        mailbox_path = Path(args.reuse_file).resolve()
        mailbox_info = load_mailbox_info(mailbox_path)
        token = create_token(mailbox_info["address"], mailbox_info["password"])
        mailbox_info["token"] = token
        mailbox_info["saved_to"] = str(mailbox_path)
        save_mailbox_info(mailbox_path, mailbox_info)
        print("Existing inbox loaded")
        print(f"Address   : {mailbox_info['address']}")
        print(f"Saved to  : {mailbox_info['saved_to']}")
        print("Service   : mail.tm")
        print("Docs      : https://docs.mail.tm/")
    else:
        domain = choose_domain(args.domain)
        address = build_address(args.address_prefix, domain)
        password = args.password or generate_password()

        account = create_account(address, password)
        token = create_token(address, password)

        mailbox_path = Path(args.save_to).resolve()
        mailbox_info = {
            "service": "mail.tm",
            "docs": "https://docs.mail.tm/",
            "address": address,
            "password": password,
            "account_id": account.get("id"),
            "token": token,
            "created_at": account.get("createdAt"),
            "saved_to": str(mailbox_path),
        }
        save_mailbox_info(mailbox_path, mailbox_info)
        print_mailbox_info(mailbox_info)

    if args.no_watch:
        return 0

    try:
        watch_inbox(
            token,
            poll_seconds=args.poll_seconds,
            show_html=args.show_html,
            max_checks=args.max_checks,
        )
    except KeyboardInterrupt:
        print()
        print("Stopped watching the inbox.")

    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
