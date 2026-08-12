# Mail Canvas

A local email and inbound-SMS workspace built with JavaScript and Python.

## Highlights

- Creates Mail.tm inboxes, syncs messages, caches message bodies, and supports JSON import / export.
- Manages multiple mailbox workspaces in the browser with `localStorage`.
- Provides a responsive inbox and message-reading interface.
- Uses Python `ThreadingHTTPServer` for local APIs and normalizes inbound Tencent Cloud, Alibaba Cloud, and generic SMS webhooks.
- Deduplicates normalized messages before displaying them in the SMS workspace.

## Run locally

Requires Python 3.10+.

```bash
python serve_mail_canvas.py
```

Open `http://127.0.0.1:8000/index.html`.

See `SMS_SETUP.md` for webhook configuration.

## Privacy

Mailbox credentials, access tokens, and local SMS workspace data are intentionally excluded from this repository. Do not commit generated JSON account or message files.

## Stack

JavaScript · Python · REST API · Webhooks · HTML · CSS

