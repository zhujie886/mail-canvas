from __future__ import annotations

import argparse
import hashlib
import json
import os
import threading
import webbrowser
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
SMS_STORE = ROOT / "sms_workspace.json"
STORE_LOCK = threading.RLock()


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def default_sms_store() -> dict:
    return {
        "version": 1,
        "updatedAt": now_iso(),
        "messages": [],
    }


def normalize_sms_store(data: object) -> dict:
    if not isinstance(data, dict):
        return default_sms_store()

    messages = data.get("messages")
    if not isinstance(messages, list):
        messages = []

    normalized = {
        "version": 1,
        "updatedAt": data.get("updatedAt") or now_iso(),
        "messages": [item for item in messages if isinstance(item, dict)],
    }
    normalized["messages"].sort(
        key=lambda item: item.get("receivedAt") or "",
        reverse=True,
    )
    return normalized


def read_sms_store() -> dict:
    with STORE_LOCK:
        if not SMS_STORE.exists():
            return default_sms_store()

        try:
            data = json.loads(SMS_STORE.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return default_sms_store()

        return normalize_sms_store(data)


def write_sms_store(data: dict) -> None:
    normalized = normalize_sms_store(data)
    normalized["updatedAt"] = now_iso()
    SMS_STORE.write_text(
        json.dumps(normalized, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def build_message_id(
    provider: str,
    external_id: str,
    phone_number: str,
    received_at: str,
    text: str,
) -> str:
    seed = "|".join(
        [
            provider.strip(),
            external_id.strip(),
            phone_number.strip(),
            received_at.strip(),
            text.strip(),
        ]
    )
    return hashlib.sha1(seed.encode("utf-8")).hexdigest()[:24]


def unix_to_iso(value: object) -> str:
    try:
        timestamp = int(str(value))
    except (TypeError, ValueError):
        return now_iso()
    return datetime.fromtimestamp(timestamp, tz=timezone.utc).astimezone().isoformat(
        timespec="seconds"
    )


def build_phone_number(mobile: object, nation_code: object) -> str:
    mobile_text = str(mobile or "").strip()
    nation_text = str(nation_code or "").strip().lstrip("+")
    if mobile_text and nation_text:
        return f"+{nation_text}{mobile_text}"
    return mobile_text


def text_or_empty(value: object) -> str:
    return str(value or "").strip()


def alibaba_time_to_iso(value: object) -> str:
    text = text_or_empty(value)
    if not text:
        return now_iso()

    formats = (
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S%z",
        "%Y-%m-%dT%H:%M:%S",
    )
    for fmt in formats:
        try:
            parsed = datetime.strptime(text, fmt)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc).astimezone()
            return parsed.astimezone().isoformat(timespec="seconds")
        except ValueError:
            continue

    return text


def alibaba_delivery_status_text(status: object) -> str:
    value = text_or_empty(status)
    mapping = {
        "1": "已发送",
        "2": "发送失败",
        "6": "已过期",
    }
    return mapping.get(value, value or "未知")


def normalize_tencent_message(item: dict) -> dict:
    phone_number = build_phone_number(item.get("mobile"), item.get("nationcode"))
    external_id = str(item.get("sid") or item.get("serial_no") or "")
    received_at = unix_to_iso(item.get("time"))
    text = str(item.get("text") or "")
    provider = "tencent-cloud"

    return {
        "id": build_message_id(provider, external_id, phone_number, received_at, text),
        "provider": provider,
        "providerLabel": "Tencent Cloud SMS",
        "providerMessageId": external_id or None,
        "direction": "inbound-reply",
        "phoneNumber": phone_number or str(item.get("mobile") or ""),
        "sender": phone_number or str(item.get("mobile") or ""),
        "receiver": str(item.get("sign") or ""),
        "text": text,
        "receivedAt": received_at,
        "extensionCode": str(item.get("extend") or ""),
        "nationCode": str(item.get("nationcode") or ""),
        "signature": str(item.get("sign") or ""),
        "raw": item,
    }


def normalize_alibaba_report(item: dict) -> dict:
    phone_number = text_or_empty(item.get("To"))
    external_id = text_or_empty(item.get("MessageId"))
    received_at = alibaba_time_to_iso(item.get("ReceiveDate") or item.get("SendDate"))
    status = text_or_empty(item.get("Status"))
    status_text = alibaba_delivery_status_text(status)
    error_code = text_or_empty(item.get("ErrorCode"))
    error_description = text_or_empty(item.get("ErrorDescription"))

    report_text = f"阿里云短信回执：状态 {status_text}"
    if error_code or error_description:
        suffix = " / ".join(part for part in [error_code, error_description] if part)
        report_text = f"{report_text}，错误 {suffix}"

    provider = "alibaba-cloud"
    return {
        "id": build_message_id(provider, external_id, phone_number, received_at, report_text),
        "provider": provider,
        "providerLabel": "Alibaba Cloud SMS",
        "providerMessageId": external_id or None,
        "direction": "delivery-report",
        "phoneNumber": phone_number,
        "sender": "",
        "receiver": phone_number,
        "text": report_text,
        "receivedAt": received_at,
        "extensionCode": "",
        "nationCode": "",
        "signature": "",
        "deliveryStatus": status,
        "deliveryStatusLabel": status_text,
        "taskId": text_or_empty(item.get("TaskId")),
        "smsSize": text_or_empty(item.get("SmsSize")),
        "sendDate": text_or_empty(item.get("SendDate")),
        "receiveDate": text_or_empty(item.get("ReceiveDate")),
        "errorCode": error_code,
        "errorDescription": error_description,
        "raw": item,
    }


def normalize_alibaba_inbound(item: dict) -> dict:
    phone_number = text_or_empty(item.get("PhoneNumber") or item.get("From"))
    external_id = text_or_empty(item.get("MessageId") or item.get("SequenceId"))
    received_at = alibaba_time_to_iso(
        item.get("ReceiveDate") or item.get("Time") or item.get("ReceivedAt")
    )
    text = text_or_empty(item.get("Content") or item.get("MessageContent") or item.get("text"))
    provider = "alibaba-cloud"

    return {
        "id": build_message_id(provider, external_id, phone_number, received_at, text),
        "provider": provider,
        "providerLabel": "Alibaba Cloud SMS",
        "providerMessageId": external_id or None,
        "direction": "inbound-reply",
        "phoneNumber": phone_number,
        "sender": phone_number,
        "receiver": text_or_empty(item.get("DestCode") or item.get("To")),
        "text": text,
        "receivedAt": received_at,
        "extensionCode": text_or_empty(item.get("DestCode")),
        "nationCode": text_or_empty(item.get("NationCode") or item.get("CountryCode")),
        "signature": text_or_empty(item.get("SignName") or item.get("Signature")),
        "raw": item,
    }


def normalize_generic_message(item: dict, fallback_provider: str) -> dict:
    provider = str(item.get("provider") or fallback_provider or "custom")
    external_id = str(item.get("providerMessageId") or item.get("messageId") or "")
    phone_number = str(item.get("phoneNumber") or item.get("sender") or "").strip()
    received_at = str(item.get("receivedAt") or now_iso()).strip()
    text = str(item.get("text") or item.get("content") or "")

    return {
        "id": item.get("id")
        or build_message_id(provider, external_id, phone_number, received_at, text),
        "provider": provider,
        "providerLabel": str(item.get("providerLabel") or provider),
        "providerMessageId": external_id or None,
        "direction": str(item.get("direction") or "inbound"),
        "phoneNumber": str(item.get("phoneNumber") or ""),
        "sender": str(item.get("sender") or phone_number),
        "receiver": str(item.get("receiver") or ""),
        "text": text,
        "receivedAt": received_at,
        "extensionCode": str(item.get("extensionCode") or ""),
        "nationCode": str(item.get("nationCode") or ""),
        "signature": str(item.get("signature") or ""),
        "raw": item.get("raw") if isinstance(item.get("raw"), dict) else item,
    }


def append_messages(incoming: list[dict]) -> int:
    if not incoming:
        return 0

    with STORE_LOCK:
        if SMS_STORE.exists():
            try:
                data = json.loads(SMS_STORE.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                data = default_sms_store()
        else:
            data = default_sms_store()

        store = normalize_sms_store(data)
        existing_ids = {item.get("id") for item in store["messages"]}
        inserted = 0

        for message in incoming:
            message_id = message.get("id")
            if not message_id or message_id in existing_ids:
                continue
            existing_ids.add(message_id)
            store["messages"].append(message)
            inserted += 1

        store["messages"].sort(
            key=lambda item: item.get("receivedAt") or "",
            reverse=True,
        )
        write_sms_store(store)

    return inserted


def delete_message(message_id: str) -> bool:
    with STORE_LOCK:
        store = read_sms_store()
        original = len(store["messages"])
        store["messages"] = [
            item for item in store["messages"] if item.get("id") != message_id
        ]
        if len(store["messages"]) == original:
            return False
        write_sms_store(store)
        return True


def clear_messages() -> None:
    with STORE_LOCK:
        write_sms_store(default_sms_store())


class MailCanvasHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, payload: dict, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> object:
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length) if length else b""
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def base_url(self) -> str:
        host = self.headers.get("Host")
        if host:
            return f"http://{host}"
        bind_host, bind_port = self.server.server_address[:2]
        return f"http://{bind_host}:{bind_port}"

    def sms_config_payload(self) -> dict:
        base_url = self.base_url()
        return {
            "baseUrl": base_url,
            "tencentCloudReplyWebhook": (
                f"{base_url}/api/sms/webhooks/tencent-cloud/reply"
            ),
            "alibabaCloudReportWebhook": (
                f"{base_url}/api/sms/webhooks/alibaba-cloud/report"
            ),
            "alibabaCloudInboundWebhook": (
                f"{base_url}/api/sms/webhooks/alibaba-cloud/inbound"
            ),
            "genericWebhook": f"{base_url}/api/sms/webhooks/generic",
            "notes": [
                "This inbox stores inbound SMS callbacks from your own approved SMS channels.",
                "Alibaba Cloud adapter supports both delivery reports and inbound MO replies.",
                "Cloud providers usually require a public HTTPS callback URL.",
                "This project does not create disposable phone numbers or random Chinese mobile numbers.",
            ],
        }

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Allow", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/api/sms/inbox":
            self.send_json(read_sms_store())
            return
        if path == "/api/sms/config":
            self.send_json(self.sms_config_payload())
            return
        super().do_GET()

    def do_POST(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/sms/messages/clear":
            clear_messages()
            self.send_json({"ok": True})
            return

        if path == "/api/sms/webhooks/tencent-cloud/reply":
            try:
                payload = self.read_json_body()
            except json.JSONDecodeError:
                self.send_json(
                    {"result": 101, "errmsg": "invalid json"},
                    status=HTTPStatus.BAD_REQUEST,
                )
                return

            if isinstance(payload, dict):
                raw_items = [payload]
            elif isinstance(payload, list):
                raw_items = [item for item in payload if isinstance(item, dict)]
            else:
                raw_items = []

            inserted = append_messages(
                [normalize_tencent_message(item) for item in raw_items]
            )
            self.send_json({"result": 0, "errmsg": "OK", "stored": inserted})
            return

        if path == "/api/sms/webhooks/alibaba-cloud/report":
            try:
                payload = self.read_json_body()
            except json.JSONDecodeError:
                self.send_json(
                    {"Code": "InvalidJson", "Message": "invalid json"},
                    status=HTTPStatus.BAD_REQUEST,
                )
                return

            if isinstance(payload, dict):
                raw_items = [payload]
            elif isinstance(payload, list):
                raw_items = [item for item in payload if isinstance(item, dict)]
            else:
                raw_items = []

            inserted = append_messages(
                [normalize_alibaba_report(item) for item in raw_items]
            )
            self.send_json({"Code": "OK", "Message": "Success", "stored": inserted})
            return

        if path == "/api/sms/webhooks/alibaba-cloud/inbound":
            try:
                payload = self.read_json_body()
            except json.JSONDecodeError:
                self.send_json(
                    {"Code": "InvalidJson", "Message": "invalid json"},
                    status=HTTPStatus.BAD_REQUEST,
                )
                return

            if isinstance(payload, dict):
                raw_items = [payload]
            elif isinstance(payload, list):
                raw_items = [item for item in payload if isinstance(item, dict)]
            else:
                raw_items = []

            inserted = append_messages(
                [normalize_alibaba_inbound(item) for item in raw_items]
            )
            self.send_json({"Code": "OK", "Message": "Success", "stored": inserted})
            return

        if path == "/api/sms/webhooks/generic":
            try:
                payload = self.read_json_body()
            except json.JSONDecodeError:
                self.send_json(
                    {"ok": False, "error": "invalid json"},
                    status=HTTPStatus.BAD_REQUEST,
                )
                return

            fallback_provider = "custom"
            messages: list[dict] = []

            if isinstance(payload, dict) and isinstance(payload.get("messages"), list):
                fallback_provider = str(payload.get("provider") or "custom")
                for item in payload["messages"]:
                    if isinstance(item, dict):
                        messages.append(normalize_generic_message(item, fallback_provider))
            elif isinstance(payload, dict):
                fallback_provider = str(payload.get("provider") or "custom")
                messages.append(normalize_generic_message(payload, fallback_provider))
            elif isinstance(payload, list):
                for item in payload:
                    if isinstance(item, dict):
                        messages.append(normalize_generic_message(item, fallback_provider))

            inserted = append_messages(messages)
            self.send_json({"ok": True, "stored": inserted})
            return

        self.send_json(
            {"ok": False, "error": f"Unknown API endpoint: {path}"},
            status=HTTPStatus.NOT_FOUND,
        )

    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        prefix = "/api/sms/messages/"
        if not path.startswith(prefix):
            self.send_json(
                {"ok": False, "error": f"Unknown API endpoint: {path}"},
                status=HTTPStatus.NOT_FOUND,
            )
            return

        message_id = path.removeprefix(prefix).strip()
        if not message_id:
            self.send_json(
                {"ok": False, "error": "message id is required"},
                status=HTTPStatus.BAD_REQUEST,
            )
            return

        deleted = delete_message(message_id)
        if not deleted:
            self.send_json(
                {"ok": False, "error": "message not found"},
                status=HTTPStatus.NOT_FOUND,
            )
            return

        self.send_json({"ok": True})


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Serve the Mail Canvas frontend and local SMS inbox API."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Default: 127.0.0.1")
    parser.add_argument("--port", type=int, default=8000, help="Default: 8000")
    parser.add_argument("--no-browser", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    os.chdir(ROOT)
    server = ThreadingHTTPServer((args.host, args.port), MailCanvasHandler)
    url = f"http://{args.host}:{args.port}/index.html"

    print(f"Mail Canvas is available at {url}")
    print("SMS API:")
    print(f"  Inbox     : http://{args.host}:{args.port}/api/sms/inbox")
    print(f"  Config    : http://{args.host}:{args.port}/api/sms/config")
    print("Press Ctrl+C to stop the local server.")

    if not args.no_browser:
        webbrowser.open(url)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
        print("Server stopped.")
    finally:
        server.server_close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
