Pod::Spec.new do |s|
  s.name           = 'DeviceKey'
  s.version        = '1.0.0'
  s.summary        = 'HMT app device key (P-256, Secure Enclave)'
  s.description    = 'Creates a device-only P-256 signing key and signs server challenges (hmt-device-key-v1).'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'LocalAuthentication', 'Security', 'AuthenticationServices'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
