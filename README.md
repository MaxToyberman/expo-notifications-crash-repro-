# expo-notifications BackgroundEventTransformer Crash Reproduction

Minimal reproduction for a crash in `BackgroundEventTransformer.swift` when the notification payload's `body` is a primitive type (e.g. a `String`) instead of a dictionary.

## Root Cause

`JSONSerialization.data(withJSONObject:)` throws an Objective-C `NSInvalidArgumentException` when given a primitive value. Swift's `do/catch` cannot catch Objective-C exceptions, so the app crashes. The `catch` block in `BackgroundEventTransformer.transform()` never fires.

This affects anyone using a non-Expo push provider (direct APNs, Firebase, Amazon SNS, etc.) that sends a primitive `body` value in silent push notifications.

## Steps to Reproduce

1. `cd expo-notifications-crash-repro`
2. `npx expo run:ios` (on a physical device — push doesn't work on simulator)
3. Copy the push token displayed on screen
4. Send a silent push directly via APNs with a primitive `body`:
   ```bash
   curl -X POST https://api.push.apple.com/3/device/<DEVICE_TOKEN> \
     -H "apns-push-type: background" \
     -H "apns-priority: 5" \
     -H "apns-topic: com.example.notificationscrashrepro" \
     -H "authorization: bearer <APNs_AUTH_TOKEN>" \
     -d '{"aps":{"content-available":1},"body":"hello world"}'
   ```

## Expected

Notification is received and processed without crash.

## Actual

App crashes with `NSInvalidArgumentException` in `BackgroundEventTransformer.swift`.

## Suggested Fix

Guard with `JSONSerialization.isValidJSONObject()` before serializing. If `body` is a `String`, use it directly as `dataString`.
