Pod::Spec.new do |s|
  s.name           = 'InvernaAlarms'
  s.version        = '1.0.0'
  s.summary        = 'Wake-up and nap alarms for Inverna (AlarmKit, iOS 26+)'
  s.description    = 'Schedules and cancels Inverna’s two alarms, the morning wake-up and the nap’s, through AlarmKit, so they ring like the Clock app’s, through silent mode and Focus.'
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
  # AlarmKit is iOS 26+: weakly linked, so the app still opens on iOS 16.4 to 18,
  # where every call is behind `#available` and the app uses a notification instead.
  s.weak_frameworks = 'AlarmKit'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
