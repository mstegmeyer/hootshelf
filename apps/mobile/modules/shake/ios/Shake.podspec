Pod::Spec.new do |s|
  s.name           = 'Shake'
  s.version        = '1.0.0'
  s.summary        = 'The accelerometer for shaking, also while the iPhone is locked and an audiobook plays'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Hootshelf'
  s.homepage       = 'https://github.com/mstegmeyer/hootshelf'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/mstegmeyer/hootshelf.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreMotion'
  s.source_files = '**/*.swift'
end
