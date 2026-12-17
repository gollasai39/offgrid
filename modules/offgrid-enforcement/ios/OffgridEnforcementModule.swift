import DeviceActivity
import ExpoModulesCore
import FamilyControls
import ManagedSettings
import SwiftUI

/**
 * iOS enforcement with Apple's Screen Time APIs.
 *
 * Requirements and limits (see docs/PLATFORM_LIMITATIONS.md):
 * - The app needs the com.apple.developer.family-controls entitlement, which
 *   Apple must approve for distribution.
 * - Apps are chosen in Apple's FamilyActivityPicker. iOS returns opaque
 *   tokens, never bundle ids or names, and the app cannot list installed apps.
 * - Shields are applied with ManagedSettingsStore. Under .individual
 *   authorization the user can revoke OFFGRID's Screen Time access in
 *   Settings at any time; the app detects and reports that.
 * - Scheduled activation while the app is closed needs a DeviceActivityMonitor
 *   app extension (not yet added to the project; see docs).
 */
public class OffgridEnforcementModule: Module {
  private let store = ManagedSettingsStore(named: ManagedSettingsStore.Name("offgrid.focus"))
  private let defaults = UserDefaults(suiteName: "group.com.offgrid.app") ?? .standard

  public func definition() -> ModuleDefinition {
    Name("OffgridEnforcement")

    AsyncFunction("requestAuthorization") { () async throws -> String in
      try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
      return self.authorizationStatusString()
    }

    AsyncFunction("presentAppPicker") { (currentSelection: String?, promise: Promise) in
      DispatchQueue.main.async {
        var selection = FamilyActivitySelection()
        if let data = currentSelection.flatMap({ Data(base64Encoded: $0) }),
           let decoded = try? JSONDecoder().decode(FamilyActivitySelection.self, from: data) {
          selection = decoded
        }
        let host = PickerHost(selection: selection) { result in
          guard let result else { promise.resolve(nil); return }
          let encoded = (try? JSONEncoder().encode(result))?.base64EncodedString()
          // Each application token is encoded on its own so modes can store one row per app.
          let tokens: [String] = result.applicationTokens.compactMap { token in
            (try? JSONEncoder().encode(token))?.base64EncodedString()
          }
          promise.resolve(["selection": encoded as Any, "applicationTokens": tokens, "categoryCount": result.categoryTokens.count])
        }
        let controller = UIHostingController(rootView: host)
        controller.modalPresentationStyle = .pageSheet
        Self.topViewController()?.present(controller, animated: true)
      }
    }

    AsyncFunction("applyRestrictions") { (planJson: String) -> String in
      guard AuthorizationCenter.shared.authorizationStatus == .approved else {
        return #"{"ok":false,"error":"Screen Time access has not been granted to OFFGRID."}"#
      }
      guard let plan = try? JSONSerialization.jsonObject(with: Data(planJson.utf8)) as? [String: Any] else {
        return #"{"ok":false,"error":"Invalid plan"}"#
      }
      self.apply(plan: plan)
      self.defaults.set(planJson, forKey: "activePlan")
      self.defaults.set(Date().timeIntervalSince1970, forKey: "activeSince")
      return #"{"ok":true}"#
    }

    AsyncFunction("endRestrictions") { (_: String) -> String in
      self.store.clearAllSettings()
      self.defaults.removeObject(forKey: "activePlan")
      self.defaults.removeObject(forKey: "activeSince")
      return #"{"ok":true}"#
    }

    AsyncFunction("getStatus") { () -> String in
      let planJson = self.defaults.string(forKey: "activePlan")
      let plan = planJson.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] }
      var problems: [String] = []
      if plan != nil && AuthorizationCenter.shared.authorizationStatus != .approved {
        problems.append("Screen Time access was turned off for OFFGRID; shields are not applied.")
      }
      let since = self.defaults.double(forKey: "activeSince")
      let status: [String: Any] = [
        "active": plan != nil,
        "sessionId": plan?["sessionId"] as Any,
        "since": since > 0 ? ISO8601DateFormatter().string(from: Date(timeIntervalSince1970: since)) : NSNull(),
        "isSimulated": false,
        "problems": problems,
      ]
      let data = try JSONSerialization.data(withJSONObject: status)
      return String(data: data, encoding: .utf8) ?? "{}"
    }

    AsyncFunction("checkPermissions") { () -> String in
      let status = self.authorizationStatusString()
      let list: [[String: Any]] = [[
        "permissionName": "IOS_FAMILY_CONTROLS",
        "status": status,
        "required": true,
        "label": "Screen Time access",
        "explanation": "Lets OFFGRID apply Screen Time shields to the apps and websites in your mode.",
      ]]
      let data = try JSONSerialization.data(withJSONObject: list)
      return String(data: data, encoding: .utf8) ?? "[]"
    }

    AsyncFunction("syncSchedule") { (entriesJson: String) in
      // Registers DeviceActivity schedules. Applying shields at the start time
      // requires the DeviceActivityMonitor extension (pending), which reads the
      // plans stored here from the shared app group.
      self.defaults.set(entriesJson, forKey: "scheduledEntries")
      guard let entries = try? JSONSerialization.jsonObject(with: Data(entriesJson.utf8)) as? [[String: Any]] else { return }
      let center = DeviceActivityCenter()
      center.stopMonitoring()
      let iso = ISO8601DateFormatter()
      iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      for entry in entries.prefix(20) {
        guard let key = entry["occurrenceKey"] as? String,
              let startString = entry["startAt"] as? String, let start = iso.date(from: startString) else { continue }
        let end = (entry["endAt"] as? String).flatMap { iso.date(from: $0) } ?? start.addingTimeInterval(15 * 60)
        let cal = Calendar.current
        let schedule = DeviceActivitySchedule(
          intervalStart: cal.dateComponents([.year, .month, .day, .hour, .minute], from: start),
          intervalEnd: cal.dateComponents([.year, .month, .day, .hour, .minute], from: end),
          repeats: false
        )
        try? center.startMonitoring(DeviceActivityName(key), during: schedule)
      }
    }
  }

  private func apply(plan: [String: Any]) {
    let isAllow = (plan["modeType"] as? String) == "ALLOW"
    let apps = (plan["apps"] as? [[String: Any]]) ?? []
    let tokens = Set(apps.compactMap { app -> ApplicationToken? in
      guard let b64 = app["appToken"] as? String, let data = Data(base64Encoded: b64) else { return nil }
      return try? JSONDecoder().decode(ApplicationToken.self, from: data)
    })
    let domains = Set(((plan["domains"] as? [String]) ?? []).map { WebDomain(domain: $0) })
    let allowAllWebsites = (plan["allowAllWebsites"] as? Bool) ?? false

    store.clearAllSettings()
    if isAllow {
      // Shield everything except the selected apps. iOS keeps Phone and
      // emergency features available regardless of shields.
      store.shield.applicationCategories = .all(except: tokens)
      store.shield.webDomainCategories = allowAllWebsites ? nil : .all()
      if !allowAllWebsites { store.webContent.blockedByFilter = .all(except: domains) }
    } else {
      store.shield.applications = tokens.isEmpty ? nil : tokens
      if !domains.isEmpty { store.webContent.blockedByFilter = .specific(domains) }
    }
    if (plan["strict"] as? Bool) == true {
      // Blocks deleting apps while the session runs. The user can still revoke
      // Screen Time access in Settings, which removes all shields.
      store.application.denyAppRemoval = true
    }
  }

  private func authorizationStatusString() -> String {
    switch AuthorizationCenter.shared.authorizationStatus {
    case .approved: return "GRANTED"
    case .denied: return "DENIED"
    case .notDetermined: return "NOT_DETERMINED"
    @unknown default: return "UNAVAILABLE"
    }
  }

  private static func topViewController() -> UIViewController? {
    let scene = UIApplication.shared.connectedScenes.first { $0.activationState == .foregroundActive } as? UIWindowScene
    var top = scene?.windows.first { $0.isKeyWindow }?.rootViewController
    while let presented = top?.presentedViewController { top = presented }
    return top
  }
}

private struct PickerHost: View {
  @State var selection: FamilyActivitySelection
  let onDone: (FamilyActivitySelection?) -> Void
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationView {
      FamilyActivityPicker(selection: $selection)
        .navigationTitle("Choose apps")
        .toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("Cancel") { onDone(nil); dismiss() } }
          ToolbarItem(placement: .confirmationAction) { Button("Done") { onDone(selection); dismiss() } }
        }
    }
  }
}
