Pod::Spec.new do |s|
  s.name           = 'OffgridEnforcement'
  s.version        = '0.1.0'
  s.summary        = 'OFFGRID Screen Time enforcement (FamilyControls, ManagedSettings, DeviceActivity).'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'OFFGRID'
  s.homepage       = 'https://github.com/gollasai39/offgrid'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'FamilyControls', 'ManagedSettings', 'DeviceActivity', 'SwiftUI'
  s.source_files   = '**/*.swift'
end
