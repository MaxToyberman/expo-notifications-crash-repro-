import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";

/**
 * Minimal reproduction for:
 * BackgroundEventTransformer crash when notification body is a primitive type.
 *
 * Steps to reproduce:
 * 1. Run this app on a physical iOS device (push notifications don't work on simulator)
 * 2. Copy the Expo push token printed on screen
 * 3. Send a silent push notification directly via APNs (NOT Expo push service)
 *    with a primitive "body" value:
 *
 *    curl -X POST https://api.push.apple.com/3/device/<DEVICE_TOKEN> \
 *      -H "apns-push-type: background" \
 *      -H "apns-priority: 5" \
 *      -H "apns-topic: <your.bundle.id>" \
 *      -H "authorization: bearer <APNs_AUTH_TOKEN>" \
 *      -d '{"aps":{"content-available":1},"body":"hello world"}'
 *
 * Expected: notification is received and processed without crash
 * Actual: app crashes with NSInvalidArgumentException in BackgroundEventTransformer.swift
 *
 * Root cause:
 *   JSONSerialization.data(withJSONObject:) throws an Objective-C NSException
 *   when given a primitive (String/Number) instead of an Array/Dictionary.
 *   Swift's do/catch cannot catch Objective-C exceptions, so the app crashes.
 *   The catch block in BackgroundEventTransformer.transform() never fires.
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function registerForPushNotifications() {
  if (!Device.isDevice) {
    return "Push notifications require a physical device";
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    return "Permission not granted";
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  return token;
}

export default function App() {
  const [token, setToken] = useState("Registering...");
  const [lastNotification, setLastNotification] = useState(null);
  const notificationListener = useRef();
  const responseListener = useRef();

  useEffect(() => {
    registerForPushNotifications().then(setToken);

    // Listen for incoming notifications
    notificationListener.current =
      Notifications.addNotificationReceivedListener((notification) => {
        console.log("Notification received:", JSON.stringify(notification));
        setLastNotification(JSON.stringify(notification.request.content, null, 2));
      });

    // Register background notification task
    Notifications.registerTaskAsync("BACKGROUND-NOTIFICATION-TASK").catch((err) =>
      console.log("Background task registration:", err)
    );

    return () => {
      if (notificationListener.current) {
        Notifications.removeNotificationSubscription(notificationListener.current);
      }
      if (responseListener.current) {
        Notifications.removeNotificationSubscription(responseListener.current);
      }
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>BackgroundEventTransformer Crash Repro</Text>

      <Text style={styles.label}>Push Token:</Text>
      <Text style={styles.token} selectable>
        {token}
      </Text>

      <Text style={styles.instructions}>
        Send a silent push via APNs with:{"\n"}
        {`{"aps":{"content-available":1},"body":"hello world"}`}
        {"\n\n"}
        The app will crash because BackgroundEventTransformer calls
        JSONSerialization.data(withJSONObject:) on the string "hello world",
        which throws an uncatchable NSInvalidArgumentException.
      </Text>

      {lastNotification && (
        <>
          <Text style={styles.label}>Last notification:</Text>
          <Text style={styles.mono}>{lastNotification}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    padding: 20,
    paddingTop: 60,
  },
  title: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 16,
    marginBottom: 4,
  },
  token: {
    fontSize: 12,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    backgroundColor: "#f0f0f0",
    padding: 8,
    borderRadius: 4,
  },
  instructions: {
    marginTop: 20,
    fontSize: 13,
    color: "#555",
    lineHeight: 20,
  },
  mono: {
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    backgroundColor: "#f0f0f0",
    padding: 8,
    borderRadius: 4,
  },
});
