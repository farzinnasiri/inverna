Pod::Spec.new do |s|
  s.name           = 'InvernaDeviceState'
  s.version        = '1.0.0'
  s.summary        = 'Low Power Mode, thermal state and device model for Inverna'
  s.description    = 'Reads ProcessInfo power and thermal state (and their change notifications) and the hardware model, so Inverna can ease its moving scene when the phone asks for less.'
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

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
