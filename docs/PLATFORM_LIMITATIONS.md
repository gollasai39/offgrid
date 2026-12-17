# Platform capabilities and limitations

OFFGRID only claims what the operating system lets it enforce. The app shows these limits on the Settings and Strict Mode screens, taken from each engine's `getCapabilities()`.

## Android

**App discovery.** `PackageManager.queryIntentActivities` with a `<queries>` launcher intent. This lists launchable apps without `QUERY_ALL_PACKAGES`, which Google Play restricts.

**App blocking (partial).** A foreground service (type `specialUse`) reads `UsageEvents` every 500 ms and opens a full-screen block activity over any app the mode does not allow. Needs *Usage access* and *Display over other apps*, both granted by the user in Settings.
- It is detection-and-cover, not OS-level suspension. A blocked app can be visible briefly before the block screen appears.
- If the user revokes either permission, blocking pauses. The engine reports this as a problem and the session is flagged.
- True suspension (`setPackagesSuspended`) needs device-owner or profile-owner status, which consumer apps do not have.

**Not used, on purpose.**
- `AccessibilityService`: Google Play restricts it to apps whose core purpose is accessibility, and requires a declaration and review ([Play policy](https://support.google.com/googleplay/android-developer/answer/10964491)). Not used.
- Device admin: it cannot stop uninstall for consumer apps, and Play discourages it for this use. Not used.

**Websites.** Not implemented yet. Planned approach: an on-device DNS filter with `VpnService`, which covers all browsers. Known limits of that approach: only one VPN can run at a time, and browsers using DNS-over-HTTPS or Private DNS can bypass it.

**Scheduling.** `AlarmManager.setExactAndAllowWhileIdle` when the user grants *Alarms and reminders* (`SCHEDULE_EXACT_ALARM`), otherwise a one-minute window alarm. `USE_EXACT_ALARM` is not requested because Play limits it to alarm and calendar apps. Alarms and an active session are restored after reboot.

**Strict Mode.** Disables the End button in OFFGRID. Android does not let a consumer app prevent itself from being force-stopped, having permissions revoked, or being uninstalled.

## iOS

Uses Apple's Screen Time APIs: FamilyControls, ManagedSettings and DeviceActivity.

- Requires the `com.apple.developer.family-controls` entitlement. Apple must approve it for distribution.
- Apps are chosen in Apple's `FamilyActivityPicker`. iOS returns opaque tokens and never app names, bundle ids, or a list of installed apps. Selected apps appear in OFFGRID as numbered entries.
- Shields: Block Mode shields the selected app tokens and web domains. Allow Mode shields all categories except the selected apps, and filters the web to the allowed domains unless "Allow all websites" is on. Apple's own limits apply; developers report a 50-token shield limit ([Apple developer forums](https://developer.apple.com/forums/thread/733361)), the same as OFFGRID's 50-target limit.
- Under `.individual` authorization the user can turn off OFFGRID's Screen Time access in Settings at any time, which removes all shields. The engine reports this.
- Strict Mode sets `denyAppRemoval` during a session, which blocks deleting apps until the session ends or Screen Time access is revoked.
- Scheduled activation while the app is closed needs a DeviceActivityMonitor app extension sharing the `group.com.offgrid.app` app group. **Pending**: the module registers schedules and stores plans in the app group, but the extension target is not in the project yet.

## Development simulator

Used automatically in Expo Go, on web, and in tests (or with `EXPO_PUBLIC_OFFGRID_FORCE_SIMULATOR=1`).
- `MockAppCatalog`: mock apps, labelled "Simulated app list (mock data)".
- `MockEnforcementEngine`: records plans, blocks nothing. Every screen shows "Development simulator: nothing is actually blocked on this device."
- "Start Focus / End Focus (simulated tap)" stands in for hardware and is recorded as `SIMULATION` / `SIMULATED_HARDWARE`. It never claims an NFC card was scanned.

## NFC (future)

`ModeActivationService.registerNfcTrigger()` takes a `HardwareTrigger`. Until one is registered, NFC activation fails with `SOURCE_NOT_AVAILABLE`. Android would use `NfcAdapter` foreground dispatch or a manifest NDEF filter; iOS would use Core NFC `NFCNDEFReaderSession`, which needs a user-initiated scan sheet.
