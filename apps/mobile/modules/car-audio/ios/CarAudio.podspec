Pod::Spec.new do |s|
  s.name           = 'CarAudio'
  s.version        = '1.0.0'
  s.summary        = 'CarPlay scene and Now Playing bridge for audiobooks'
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Hootshelf'
  s.homepage       = 'https://github.com/mstegmeyer/hootshelf'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/mstegmeyer/hootshelf.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'Expo'
  s.frameworks     = 'CarPlay', 'MediaPlayer'
  s.source_files   = '**/*.swift'
end
