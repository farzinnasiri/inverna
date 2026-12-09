Pod::Spec.new do |s|
  s.name           = 'InvernaVolume'
  s.version        = '1.0.0'
  s.summary        = 'Reads and sets the iPhone volume for Inverna onboarding'
  s.description    = 'Onboarding asks for the volume to be turned up a little when it is very low, with a slider that moves the phone’s own volume.'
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
  s.frameworks = 'AVFoundation', 'MediaPlayer'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
