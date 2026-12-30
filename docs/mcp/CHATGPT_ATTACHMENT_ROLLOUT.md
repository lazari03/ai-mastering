# ChatGPT attachments and paid audio delivery

- Official listing: https://chatgpt.com/plugins/plugin_asdk_app_6aeb82d8c84c8191a513b7a28560db1c
- `get_account` distinguishes paid monthly allowance and purchased master credits from website-only free trials.
- `upload_chat_audio` accepts the host-provided file descriptor (OpenAI `fileParams`); it checks paid allowance before retrieving the attachment and never consumes credits.
- `start_mastering` reserves a paid monthly master or purchased credit atomically; failures refund as before. Website free trials and previews are unchanged.
- `get_master_result` returns measurements and an expiring resource link only for a settled paid reservation. The HTTP route independently checks the same proof; it does not treat a free trial as paid. Previously paid jobs remain downloadable within the retention window after the last credit is used.
- `analyze_chat_audio` supports free source-only loudness and chord/key/BPM analysis (up to 25 MB, five minutes, five per 15 minutes by default; two concurrent across users). No audio render, preview, download, or credit consumption.
- Legacy upload-link tool remains for non-ChatGPT clients and is hidden from the ChatGPT model with private visibility. It uses the same paid guard.
- File download URLs are credentials: do not log them. The server accepts only HTTPS OpenAI file-host URLs, refuses redirects, bounds size and duration, validates bytes and expires temporary files.

## Release acceptance

1. CI backend tests and frontend lint/build; deploy production.
2. Refresh the tool schema in a connected test ChatGPT plugin, or check continuous review for the published listing. Verify the attachment picker passes real file descriptors on supported web/mobile clients; don't replace the link with a pasted URL.
3. With a free test account and no purchased credits, verify account and analysis work, paid import and mastering fail, and no audio link appears. Verify the free website flow remains available.
4. With an authorized paid test account, attach a test audio file, confirm mastering, verify one reservation, and verify the signed resource link/download in ChatGPT. Check the last credit still permits the already-paid download; do not double-charge on retries. Use an approved test fixture/account.
5. Verify the site's ChatGPT CTA opens the official listing. Published tool changes may require review; a backend deployment alone is not proof of end-to-end chat attachment UI availability.
