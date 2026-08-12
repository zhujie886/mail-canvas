# SMS Studio Setup

This project supports compliant inbound SMS callbacks from your own SMS channel.
It does not create disposable numbers or random Chinese mobile numbers.

## Start the app

Run:

```powershell
python serve_mail_canvas.py
```

Open:

```text
http://127.0.0.1:8000/index.html
```

The page shows the current webhook URLs in the `SMS Studio` section.

## Important note

Cloud SMS vendors usually require a public HTTPS callback URL.
If you run this only on `127.0.0.1`, the vendor cannot reach your webhook directly.
You need to expose this service through your own server, reverse proxy, or HTTPS tunnel.

## Tencent Cloud SMS

Use the webhook shown in the page:

```text
http://<your-host>/api/sms/webhooks/tencent-cloud/reply
```

This endpoint is designed for inbound reply callbacks.
Stored fields include:

- provider
- phoneNumber
- sender
- receiver / signature
- text
- receivedAt
- providerMessageId
- raw payload

## Alibaba Cloud SMS

Alibaba Cloud has two different callback types you may want to wire into this app:

- `SmsReport`: delivery receipts for sent messages
- `InboundSms`: MO / upstream replies from end users

### Alibaba Cloud delivery receipts

Use:

```text
http://<your-host>/api/sms/webhooks/alibaba-cloud/report
```

This endpoint stores delivery reports as `direction: "delivery-report"`.
The displayed message text is generated from report fields such as:

- `Status`
- `MessageId`
- `TaskId`
- `SendDate`
- `ReceiveDate`
- `ErrorCode`
- `ErrorDescription`

### Alibaba Cloud inbound SMS

Use:

```text
http://<your-host>/api/sms/webhooks/alibaba-cloud/inbound
```

This endpoint stores user replies as `direction: "inbound-reply"`.
Expected fields may include:

- `PhoneNumber`
- `Content` or `MessageContent`
- `DestCode`
- `MessageId`
- `ReceiveDate`

## Generic webhook

For other providers, POST JSON to:

```text
http://<your-host>/api/sms/webhooks/generic
```

Supported payload forms:

### Single message

```json
{
  "provider": "custom-sms",
  "providerLabel": "Custom SMS",
  "providerMessageId": "abc123",
  "phoneNumber": "+8613800138000",
  "sender": "+8613800138000",
  "receiver": "YourChannel",
  "text": "Test message",
  "receivedAt": "2026-03-23T10:00:00+08:00",
  "direction": "inbound"
}
```

### Batch payload

```json
{
  "provider": "custom-sms",
  "messages": [
    {
      "providerMessageId": "abc123",
      "phoneNumber": "+8613800138000",
      "sender": "+8613800138000",
      "receiver": "YourChannel",
      "text": "Test message",
      "receivedAt": "2026-03-23T10:00:00+08:00"
    }
  ]
}
```

## Local storage

Inbound SMS is persisted to:

```text
sms_workspace.json
```

The web UI can:

- poll the local SMS inbox API
- show received messages
- export messages
- delete one message
- clear all locally stored messages
