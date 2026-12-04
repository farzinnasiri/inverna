Pod::Spec.new do |s|
  s.name           = 'InvernaCoreHaptics'
  s.version        = '1.0.0'
  s.summary        = 'Continuous Core Haptics instruments for Inverna onboarding'
  s.description    = 'Native Apple Core Haptics patterns (grit-to-smooth hold, slowing heartbeat, thermal swell, breath exhale) for Inverna.'
  s.license        = 'MIT'
  s.author         = 'Inverna'
  s.homepage       = 'https://inverna.app'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreHaptics'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
